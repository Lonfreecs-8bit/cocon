-- Tables et fonctions de Cocon, déjà en place dans Supabase. Aucune table de QCM n’est concernée.

create table public.cocon_state (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  rev integer not null default 1,
  data jsonb not null check (octet_length(data::text) < 1000000),
  updated_at timestamptz not null default now()
);
comment on table public.cocon_state is 'App Cocon : une sauvegarde par compte, sans lien avec QCM.';
alter table public.cocon_state enable row level security;
revoke all on public.cocon_state from anon, authenticated;
grant select, insert, update on public.cocon_state to authenticated;
create policy cocon_read on public.cocon_state for select to authenticated using (user_id = (select auth.uid()));
create policy cocon_add on public.cocon_state for insert to authenticated with check (user_id = (select auth.uid()));
create policy cocon_edit on public.cocon_state for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create table public.cocon_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 40),
  code text not null unique,
  owner uuid references auth.users on delete set null,
  goal integer not null default 20 check (goal between 1 and 2000),
  created_at timestamptz not null default now()
);
create table public.cocon_members (
  user_id uuid primary key references auth.users on delete cascade,
  group_id uuid not null references public.cocon_groups on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  joined_at timestamptz not null default now(),
  days jsonb not null default '{}' check (jsonb_typeof(days) = 'object' and octet_length(days::text) < 400000),
  extra jsonb not null default '{}' check (jsonb_typeof(extra) = 'object' and octet_length(extra::text) < 20000),
  live jsonb,
  live_until timestamptz,
  seen_at timestamptz not null default now(),
  changed_at timestamptz not null default now()
);
create index cocon_members_group on public.cocon_members(group_id);
create table public.cocon_cheers (
  id bigint generated always as identity primary key,
  group_id uuid not null references public.cocon_groups on delete cascade,
  from_id uuid not null references auth.users on delete cascade,
  to_id uuid not null references auth.users on delete cascade,
  kind text not null check (kind in ('👏','🔥','💪','☕')),
  at timestamptz not null default now()
);
create index cocon_cheers_group on public.cocon_cheers(group_id, at);
create index cocon_cheers_from on public.cocon_cheers(from_id);
create index cocon_cheers_to on public.cocon_cheers(to_id);
create table public.cocon_tries (user_id uuid not null references auth.users on delete cascade, at timestamptz not null default now());
create index cocon_tries_user on public.cocon_tries(user_id, at);
comment on table public.cocon_groups is 'App Cocon. Accès uniquement par les fonctions cocon_group_*.';

alter table public.cocon_groups enable row level security;
alter table public.cocon_members enable row level security;
alter table public.cocon_cheers enable row level security;
alter table public.cocon_tries enable row level security;
revoke all on public.cocon_groups, public.cocon_members, public.cocon_cheers, public.cocon_tries from anon, authenticated;

create function public.cocon_new_code() returns text language plpgsql volatile set search_path = '' as $$
declare c text; b bytea;
begin
  loop
    b := extensions.gen_random_bytes(6);
    select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', get_byte(b, i) % 31 + 1, 1), '') into c from generate_series(0, 5) i;
    exit when not exists (select 1 from public.cocon_groups where code = c);
  end loop;
  return c;
end $$;

create function public.cocon_group_leave(p_user uuid default null) returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); who uuid := coalesce(p_user, auth.uid()); g uuid;
begin
  select group_id into g from public.cocon_members where user_id = me;
  if g is null then return; end if;
  if who <> me and not exists (select 1 from public.cocon_groups where id = g and owner = me) then raise exception 'reserve au createur' using errcode = '42501'; end if;
  delete from public.cocon_members where user_id = who and group_id = g;
  delete from public.cocon_cheers where group_id = g and who in (from_id, to_id);
  if not exists (select 1 from public.cocon_members where group_id = g) then delete from public.cocon_groups where id = g;
  else
    update public.cocon_groups set owner = (select user_id from public.cocon_members where group_id = g order by joined_at limit 1)
      where id = g and not exists (select 1 from public.cocon_members m where m.group_id = g and m.user_id = owner);
  end if;
end $$;

create function public.cocon_group_create(p_name text, p_me text) returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); g uuid;
begin
  if me is null then raise exception 'connexion requise' using errcode = '42501'; end if;
  perform public.cocon_group_leave();
  insert into public.cocon_groups(name, code, owner) values (trim(p_name), public.cocon_new_code(), me) returning id into g;
  insert into public.cocon_members(user_id, group_id, name) values (me, g, trim(p_me));
end $$;

create function public.cocon_group_join(p_code text, p_me text) returns text language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); g uuid;
begin
  if me is null then raise exception 'connexion requise' using errcode = '42501'; end if;
  delete from public.cocon_tries where user_id = me and at < now() - interval '10 minutes';
  if (select count(*) from public.cocon_tries where user_id = me) >= 10 then return 'attends'; end if;
  select id into g from public.cocon_groups where code = upper(regexp_replace(p_code, '[^A-Za-z0-9]', '', 'g')) for update;
  if g is null then insert into public.cocon_tries(user_id) values (me); return 'inconnu'; end if;
  if exists (select 1 from public.cocon_members where user_id = me and group_id = g) then return 'ok'; end if;
  if (select count(*) from public.cocon_members where group_id = g) >= 20 then return 'complet'; end if;
  perform public.cocon_group_leave();
  insert into public.cocon_members(user_id, group_id, name) values (me, g, trim(p_me));
  return 'ok';
end $$;

create function public.cocon_group_edit(p_name text, p_goal integer, p_new_code boolean default false) returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.cocon_groups set name = trim(p_name), goal = p_goal, code = case when p_new_code then public.cocon_new_code() else code end where owner = auth.uid()
    and id = (select group_id from public.cocon_members where user_id = auth.uid());
  if not found then raise exception 'reserve au createur' using errcode = '42501'; end if;
end $$;

-- Un argument null laisse la valeur en place ; p_live = {} arrête le direct.
create function public.cocon_group_publish(p_name text default null, p_days jsonb default null, p_extra jsonb default null, p_live jsonb default null) returns void language plpgsql security definer set search_path = '' as $$
declare on_air boolean := p_live is not null and p_live <> '{}';
begin
  if on_air and not (p_live->>'phase' in ('focus','short','long') and (p_live->>'left')::bigint between 0 and 10800000 and (p_live->>'run')::bigint between 0 and 10800000 and octet_length(p_live::text) < 1000) then
    raise exception 'direct invalide' using errcode = '22023';
  end if;
  update public.cocon_members set
    name = coalesce(nullif(trim(p_name), ''), name), extra = coalesce(p_extra, extra),
    days = coalesce(p_days, days), changed_at = case when p_days is null then changed_at else now() end,
    live = case when p_live is null then live when on_air then p_live - 'left' end,
    live_until = case when p_live is null then live_until when on_air then now() + (p_live->>'left')::bigint * interval '1 millisecond' end,
    seen_at = now()
  where user_id = auth.uid();
end $$;

create function public.cocon_group_cheer(p_to uuid, p_kind text) returns boolean language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); g uuid;
begin
  select a.group_id into g from public.cocon_members a join public.cocon_members b using (group_id) where a.user_id = me and b.user_id = p_to and p_to <> me;
  if g is null then raise exception 'pas dans ton groupe' using errcode = '42501'; end if;
  if exists (select 1 from public.cocon_cheers where from_id = me and to_id = p_to and at > now() - interval '5 minutes') then return false; end if;
  delete from public.cocon_cheers where group_id = g and at < now() - interval '14 days';
  insert into public.cocon_cheers(group_id, from_id, to_id, kind) values (g, me, p_to, p_kind);
  return true;
end $$;

-- p_since évite de renvoyer l'historique de ceux qui n'ont pas bougé.
create function public.cocon_group_view(p_since timestamptz default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); g public.cocon_groups;
begin
  update public.cocon_members set seen_at = now() where user_id = me;
  select x.* into g from public.cocon_groups x join public.cocon_members m on m.group_id = x.id where m.user_id = me;
  if g.id is null then return null; end if;
  return jsonb_build_object('id', g.id, 'name', g.name, 'code', g.code, 'goal', g.goal, 'mine', g.owner = me, 'now', now(),
    'members', (select jsonb_agg(jsonb_build_object('id', m.user_id, 'me', m.user_id = me, 'owner', m.user_id = g.owner, 'name', m.name,
        'seen', extract(epoch from now() - m.seen_at)::int, 'extra', m.extra,
        'days', case when p_since is null or m.changed_at > p_since - interval '10 seconds' then m.days end,
        'live', case when m.live is not null then m.live || jsonb_build_object('left', (extract(epoch from m.live_until - now()) * 1000)::bigint) end) order by m.joined_at)
      from public.cocon_members m where m.group_id = g.id),
    'cheers', (select coalesce(jsonb_agg(c order by c.id desc), '[]') from (select id, from_id as "from", to_id as "to", kind, extract(epoch from now() - at)::int as ago
      from public.cocon_cheers where group_id = g.id and at > now() - interval '7 days' order by id desc limit 40) c));
end $$;

revoke execute on function public.cocon_new_code() from public, anon, authenticated;
revoke execute on function public.cocon_group_leave(uuid), public.cocon_group_create(text,text), public.cocon_group_join(text,text), public.cocon_group_edit(text,integer,boolean),
  public.cocon_group_publish(text,jsonb,jsonb,jsonb), public.cocon_group_cheer(uuid,text), public.cocon_group_view(timestamptz) from public, anon;
grant execute on function public.cocon_group_leave(uuid), public.cocon_group_create(text,text), public.cocon_group_join(text,text), public.cocon_group_edit(text,integer,boolean),
  public.cocon_group_publish(text,jsonb,jsonb,jsonb), public.cocon_group_cheer(uuid,text), public.cocon_group_view(timestamptz) to authenticated;

-- Chacun ne peut supprimer que son propre compte ; le reste part en cascade.
create function public.cocon_delete_me() returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'connexion requise' using errcode = '42501'; end if;
  perform public.cocon_group_leave();
  delete from auth.users where id = auth.uid();
end $$;
revoke execute on function public.cocon_delete_me() from public, anon;
grant execute on function public.cocon_delete_me() to authenticated;
