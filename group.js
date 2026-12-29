// Groupe : qui a travaillé combien. Calculs purs, puis échanges avec le serveur (fonctions cocon_group_*).
import { log, summary, streaks, span, addDays, key } from './stats.js';
import { week } from './habits.js';
import { rpc } from './account.js';

export const METRICS = {
  focus: ['Temps', s => s.focus], score: ['Score', s => s.score], timers: ['Minuteurs', s => s.timers],
  tasks: ['Tâches', s => s.tasks], streak: ['Série', s => s.streak],
};

const number = (n, max) => Number.isFinite(n) && n > 0 ? Math.min(n, max) : 0;
// Les données viennent d'autres personnes : rien d'inattendu ne doit passer dans les calculs ou l'affichage.
export function cleanDays(days) {
  const out = {};
  for (const [k, d] of Object.entries(days ?? {})) {
    if (!/^\d{4}-\d\d-\d\d$/.test(k) || !d) continue;
    out[k] = { focus: number(d.focus, 864e5), break: number(d.break, 864e5), timers: Math.round(number(d.timers, 999)), tasks: Math.round(number(d.tasks, 999)), started: d.started === true };
  }
  return out;
}
export const onAir = (m, now) => m.live && m.until > now ? m.live.phase : null;

// Jours du membre, session en cours comprise : le classement avance en direct.
export function daysOf(m, now) {
  if (!m.live) return m.days;
  const run = number(m.live.run, 108e5), begun = m.until - run, ms = Math.min(run, Math.max(0, now - begun));
  return ms ? log(m.days, new Date(begun), { [m.live.phase === 'focus' ? 'focus' : 'break']: ms }) : m.days;
}

export function board(members, period, metric, now) {
  const today = new Date(now), get = METRICS[metric][1];
  const monday = week(today)[0], sinceMonday = Math.round((addDays(today, 0) - monday) / 864e5) + 1;
  const rows = members.map(m => {
    const days = daysOf(m, now), length = period === 'week' ? sinceMonday : period === 'all' ? span(days, today) : Number(period);
    const s = { ...summary(days, today, length), streak: streaks(days, today).current };
    return { m, s, value: get(s), last7: Array.from({ length: 7 }, (_, i) => days[key(addDays(today, i - 6))]?.focus ?? 0) };
  }).sort((a, b) => b.value - a.value || b.s.focus - a.s.focus);
  rows.forEach((r, i) => { r.rank = i && r.value === rows[i - 1].value ? rows[i - 1].rank : i + 1; });
  return rows;
}

// Semaine du lundi au dimanche : total du groupe et vainqueur de la semaine passée.
export function weekly(members, now) {
  const together = board(members, 'week', 'focus', now).reduce((s, r) => s + r.s.focus, 0);
  const sunday = addDays(week(new Date(now))[0], -1);
  const last = members.map(m => ({ m, focus: summary(m.days, sunday, 7).focus })).sort((a, b) => b.focus - a.focus)[0];
  return { together, champion: last?.focus ? last : null };
}

export function receive(view, known, now) {
  if (!view) return null;
  const before = known?.id === view.id ? known.members : [];
  return { ...view, members: view.members.map(m => ({
    ...m, name: String(m.name), days: m.days ? cleanDays(m.days) : before.find(b => b.id === m.id)?.days ?? {},
    live: m.live && ['focus', 'short', 'long'].includes(m.live.phase) ? m.live : null, until: m.live ? now + Number(m.live.left) : 0,
  })) };
}

let sent = {};
export function connectGroup() {
  let group = null;
  return {
    get now() { return group; },
    async load() {
      group = receive(await rpc('cocon_group_view', { p_since: group?.now ?? null }), group, Date.now());
      return group;
    },
    create: async (name, me) => { group = null; sent = {}; await rpc('cocon_group_create', { p_name: name, p_me: me }); },
    join: async (code, me) => { group = null; sent = {}; return rpc('cocon_group_join', { p_code: code, p_me: me }); },
    leave: async user => { await rpc('cocon_group_leave', { p_user: user ?? null }); if (!user) { group = null; sent = {}; } },
    edit: (name, goal, renew = false) => rpc('cocon_group_edit', { p_name: name, p_goal: goal, p_new_code: renew }),
    cheer: (to, kind) => rpc('cocon_group_cheer', { p_to: to, p_kind: kind }),
    forget() { group = null; sent = {}; },
    // N'envoie que ce qui a changé. live : objet = en cours, null = rien en cours sur cet appareil.
    async publish({ name, days, extra, live, liveKey }) {
      if (!group) return;
      const next = { name, extra: JSON.stringify(extra), live: liveKey, ...days && { days: JSON.stringify(days) } };
      const body = {};
      if (next.name !== sent.name) body.p_name = name;
      if (next.extra !== sent.extra) body.p_extra = extra;
      if (days && next.days !== sent.days) body.p_days = days;
      if (live ? next.live !== sent.live : sent.live) body.p_live = live ?? {}; // un appareil au repos n'arrête pas le direct d'un autre
      if (!Object.keys(body).length) return;
      await rpc('cocon_group_publish', body);
      sent = { ...sent, ...next };
    },
  };
}
