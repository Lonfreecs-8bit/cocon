// Écran du groupe. Les noms et textes viennent d'autres personnes : toujours textContent, jamais innerHTML.
import { METRICS, board, weekly, onAir, connectGroup } from './group.js';
import { duration, key } from './stats.js';
import { doneThisWeek } from './habits.js';
import { remaining } from './timer.js';
import { session } from './account.js';

const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
export const readGroup = text => {
  const code = (text.match(/groupe=([a-z0-9]{6})\b/i)?.[1] ?? text.replace(/[^a-z0-9]/gi, '')).toUpperCase();
  return code.length === 6 ? code : null;
};
const spaced = code => `${code.slice(0, 3)}-${code.slice(3)}`;
const ago = s => s < 90 ? 'à l’instant' : s < 5400 ? `il y a ${Math.round(s / 60)} min` : s < 129600 ? `il y a ${Math.round(s / 3600)} h` : `il y a ${Math.round(s / 86400)} jours`;
const plural = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`;
const show = { focus: duration, score: n => `${n} pts`, timers: n => plural(n, 'minuteur'), tasks: n => plural(n, 'tâche'), streak: n => plural(n, 'jour') };
export function avatar(name, live) {
  const node = el('i', { textContent: [...name.trim()][0]?.toUpperCase() ?? '?', className: live ? `face ${live}` : 'face' });
  node.style.background = `hsl(${[...name].reduce((s, c) => s + c.charCodeAt(0) * 37, 0) % 360} 55% 38%)`;
  return node;
}

export function setupGroup(state, { save, say, pressed, openMember, openLogin, joinRoom, ready }) {
  const api = connectGroup(), view = { period: 'week', metric: 'focus' };
  let failed = false, loading = null, wrong = null;
  const members = () => api.now?.members ?? [];

  function status(m, now) {
    const live = onAir(m, now), left = Math.ceil((m.until - now) / 60000);
    if (live === 'focus') return `En focus${m.live.up ? ` depuis ${Math.max(1, Math.round((180 * 60000 - (m.until - now)) / 60000))} min` : `, encore ${left} min`}${m.live.task ? ` · ${String(m.live.task)}` : ''}`;
    if (live) return `En pause, encore ${left} min`;
    return m.me || m.seen < 90 ? 'En ligne' : `Vu ${ago(m.seen)}`;
  }

  function render() {
    const now = Date.now(), group = api.now, others = members().filter(m => !m.me && onAir(m, now) === 'focus').length;
    $('focusing').textContent = others || '';
    $('openGroup').title = others ? `Groupe, ${others} en focus` : 'Groupe';
    if (!$('settings').open || $('group').hidden) return;
    $('groupGate').hidden = !!session();
    $('groupOut').hidden = !session() || !!group || !!loading;
    $('groupIn').hidden = !group;
    $('groupWait').hidden = !session() || !!group || !loading;
    $('groupError').hidden = !failed;
    if (!group) return;

    const { together, champion } = weekly(group.members, now), goal = group.goal * 36e5, live = group.members.filter(m => onAir(m, now) === 'focus').length;
    $('groupName').textContent = group.name;
    $('groupCode').textContent = spaced(group.code);
    $('together').textContent = duration(together);
    $('togetherGoal').textContent = together >= goal ? `Objectif de ${group.goal} h atteint 🎉` : `sur ${group.goal} h. Encore ${duration(goal - together)} d’ici dimanche.`;
    $('togetherBar').style.transform = `scaleX(${Math.min(1, together / goal)})`;
    $('liveNow').textContent = live ? `${live} en focus maintenant` : 'Personne en focus. À toi de lancer le mouvement.';
    $('champion').hidden = !champion;
    if (champion) $('champion').textContent = `🏆 La semaine passée : ${champion.m.name}, ${duration(champion.focus)}`;

    pressed('#groupPeriods button', 'period', view.period);
    pressed('#groupMetrics button', 'metric', view.metric);
    const rows = board(group.members, view.period, view.metric, now), top = rows[0].value || 1;
    const mine = rows.findIndex(r => r.m.me), ahead = rows.findLast((r, i) => i < mine && r.value > rows[mine].value);
    $('gap').textContent = group.members.length < 2 ? 'Envoie le code à tes amis pour lancer la course.'
      : !rows[0].value ? 'Rien pour l’instant. Le premier minuteur prend la tête.'
      : ahead ? `Il te manque ${show[view.metric](view.metric === 'focus' ? Math.max(60000, ahead.value - rows[mine].value) : ahead.value - rows[mine].value)} pour rattraper ${ahead.m.name}.`
      : 'Tu es en tête. Continue !';
    list(rows, top, now);

    $('cheers').replaceChildren(...group.cheers.map(c => {
      const name = id => { const m = members().find(x => x.id === id); return m?.me ? 'toi' : m?.name ?? 'quelqu’un'; };
      const from = name(c.from);
      return el('li', {}, el('span', { textContent: `${c.kind} ${from === 'toi' ? 'Tu encourages' : `${from} encourage`} ${name(c.to)}` }), el('small', { textContent: ago(c.ago) }));
    }));
    $('cheersBox').hidden = !group.cheers.length;
    $('share').checked = state.share;
    $('groupAdmin').hidden = !group.mine;
    if (document.activeElement?.form !== $('groupEdit')) { $('editName').value = group.name; $('editGoal').value = group.goal; }
  }

  function list(rows, top, now) {
    const box = $('ranking'), before = new Map([...box.children].map(li => [li.dataset.id, li.offsetTop])), focused = document.activeElement?.dataset.key;
    box.replaceChildren(...rows.map(({ m, value, last7, rank }) => {
      const max = Math.max(...last7, 1), bars = el('span', { className: 'spark' }, ...last7.map(v => { const i = el('i'); i.style.height = `${Math.max(8, v / max * 100)}%`; if (!v) i.className = 'none'; return i; }));
      bars.setAttribute('aria-hidden', 'true');
      const fill = el('span', { className: 'fill' });
      fill.style.transform = `scaleX(${value / top})`;
      const open = el('button', { className: 'open', onclick: () => openMember(m.id) }, fill,
        el('b', { className: 'rank', textContent: rank < 4 && value ? '🥇🥈🥉'.slice(rank * 2 - 2, rank * 2) : rank }), avatar(m.name, onAir(m, now)),
        el('span', { className: 'what' }, el('strong', { textContent: m.me ? `${m.name} (toi)` : m.name }), el('small', { textContent: status(m, now) })),
        bars, el('b', { className: 'value', textContent: show[view.metric](value) }));
      open.dataset.key = `open${m.id}`;
      const li = el('li', { className: m.me ? 'me' : '' }, open);
      li.dataset.id = m.id;
      if (onAir(m, now) && typeof m.live.room === 'string' && !m.me && m.live.room !== state.room?.code) li.append(action('Rejoindre', `room${m.id}`, `Rejoindre le salon de ${m.name}`, () => joinRoom(m.live.room)));
      if (!m.me) li.append(action('🔥', `cheer${m.id}`, `Encourager ${m.name}`, () => cheer(m.id, '🔥')));
      return li;
    }));
    if (focused) box.querySelector(`[data-key="${CSS.escape(focused)}"]`)?.focus();
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    for (const li of box.children) { // un dépassement se voit : la ligne glisse vers sa nouvelle place
      const shift = before.get(li.dataset.id) - li.offsetTop;
      if (shift) li.animate([{ transform: `translateY(${shift}px)` }, { transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.22, 1, .36, 1)' });
    }
  }
  function action(text, id, label, onclick) {
    const b = el('button', { className: 'soft', textContent: text, onclick });
    b.dataset.key = id;
    b.setAttribute('aria-label', label);
    return b;
  }

  async function attempt(work) {
    try { return await work(); } catch (e) {
      console.warn('groupe', e.message);
      say(navigator.onLine ? 'Ça n’a pas marché. Réessaie.' : 'Il faut internet pour le groupe.');
    }
  }
  async function cheer(id, kind) {
    const done = await attempt(() => api.cheer(id, kind));
    if (done === undefined) return;
    const { name } = members().find(m => m.id === id);
    say(done ? `${kind} envoyé à ${name}` : `Tu viens déjà d’encourager ${name}`);
    if (done) load();
  }

  function load() {
    if (!session()) { api.forget(); render(); return Promise.resolve(); }
    return loading ??= (async () => {
      try {
        const known = api.now?.id, group = await api.load();
        failed = false;
        const news = group?.cheers.filter(c => c.id > (state.cheer ?? 0) && members().find(m => m.me)?.id === c.to) ?? [];
        if (news.length) say(`${news[0].kind} ${members().find(m => m.id === news[0].from)?.name ?? 'Quelqu’un'} t’encourage`);
        if (group?.cheers[0]?.id > (state.cheer ?? 0)) { state.cheer = group.cheers[0].id; save(); }
        if (group && known !== group.id) await publish();
      } catch (e) { console.warn('groupe', e.message); failed = true; }
      loading = null;
      render();
    })();
  }

  // Le groupe voit le temps et les nombres. Les textes (tâche, objectifs, habitudes) seulement si tu l'acceptes.
  async function publish() {
    if (!api.now || !session()) return;
    const { timer } = state, now = Date.now(), today = new Date();
    const task = state.share && timer.phase === 'focus' ? state.tasks.find(t => !t.done)?.text.slice(0, 80) : undefined;
    const progress = list => list.map(h => ({ emoji: h.emoji, name: h.name, done: doneThisWeek(h, today), target: h.target, today: !!h.days[key(today)] }));
    const extra = state.share ? {
      habits: progress(state.habits).slice(0, 20),
      goals: state.goals.slice(0, 20).map(g => {
        const linked = progress(state.habits.filter(h => h.goal === g.id));
        return { emoji: g.emoji, name: g.name, date: g.date, reached: g.done, done: linked.reduce((s, h) => s + Math.min(h.done, h.target), 0), target: linked.reduce((s, h) => s + h.target, 0) };
      }),
    } : {};
    const live = timer.endAt === null ? null : { phase: timer.phase, run: timer.left, left: Math.round(remaining(timer, now)), up: timer.up, task, room: state.room?.code };
    try { await api.publish({ name: state.name, days: state.days, extra, live, liveKey: live && `${timer.endAt}|${task}|${live.room}` }); }
    catch (e) { console.warn('partage', e.message); } // repris à la synchro suivante
  }

  function named() {
    const name = $('groupMe').value.trim();
    if (!name) { $('groupMe').focus(); say('Écris d’abord ton prénom'); return null; }
    state.name = $('name').textContent = name;
    save();
    return name;
  }
  async function enter(work) {
    const button = document.activeElement;
    const result = await attempt(work);
    if (result === undefined) return;
    state.invite = null;
    await loading;
    await load();
    button?.blur?.();
  }
  $('groupCreate').onsubmit = e => {
    e.preventDefault();
    const me = named();
    if (me) enter(async () => { await api.create($('newGroup').value.trim() || `Groupe de ${me}`.slice(0, 40), me); return true; });
  };
  $('groupJoin').onsubmit = e => {
    e.preventDefault();
    const code = readGroup($('joinCode').value), unknown = `Aucun groupe n’a le code ${code && spaced(code)}. Vérifie-le chez ton ami.`;
    if (!code) return say('Le code fait 6 lettres ou chiffres');
    if (code === wrong) return say(unknown); // renvoyer le même mauvais code userait les 10 essais
    const me = named();
    if (me) enter(async () => {
      const answer = await api.join(code, me);
      if (answer === 'ok') return true;
      if (answer === 'inconnu') wrong = code;
      say({ inconnu: unknown, complet: 'Ce groupe est complet (20 personnes)', attends: 'Trop d’essais. Attends 10 minutes.' }[answer]);
    });
  };
  $('invite').onclick = async () => {
    const url = `${location.origin}${location.pathname}#groupe=${api.now.code}`, text = `Rejoins mon groupe « ${api.now.name} » sur Cocon. Code : ${spaced(api.now.code)}`;
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ title: 'Cocon', text, url });
      else { await navigator.clipboard.writeText(`${text}\n${url}`); say('Invitation copiée'); }
    } catch (e) { if (e.name !== 'AbortError') say(`Code : ${spaced(api.now.code)}`); }
  };
  $('leaveGroup').onclick = async () => {
    if (!confirm(`Quitter « ${api.now.name} » ? Le groupe ne verra plus tes stats.`)) return;
    await attempt(() => api.leave());
    load();
  };
  $('groupEdit').onsubmit = async e => {
    e.preventDefault();
    const goal = Math.round(Number($('editGoal').value));
    if (!$('editName').value.trim() || !(goal >= 1 && goal <= 2000)) return say('Vérifie le nom et l’objectif');
    if (await attempt(async () => { await api.edit($('editName').value, goal); return true; })) { document.activeElement.blur(); say('Groupe modifié'); load(); }
  };
  $('renewCode').onclick = async () => {
    if (!confirm('Changer le code ? L’ancien ne marchera plus. Les membres actuels restent.')) return;
    if (await attempt(async () => { await api.edit(api.now.name, api.now.goal, true); return true; })) load();
  };
  $('share').onchange = () => { state.share = $('share').checked; save(); publish(); };
  $('groupLogin').onclick = openLogin;
  for (const option of ['period', 'metric']) document.querySelectorAll(`#group [data-${option}]`).forEach(b => { b.onclick = () => { view[option] = b.dataset[option]; render(); }; });

  setInterval(() => { if (!document.hidden && $('settings').open) load(); }, 15000);
  setInterval(() => { if (!document.hidden) load(); }, 60000);
  return {
    render, load, publish, cheer,
    member: id => members().find(m => m.id === id),
    mine: () => api.now?.mine,
    async kick(m) {
      if (!confirm(`Retirer ${m.name} du groupe ?`)) return false;
      await attempt(() => api.leave(m.id));
      load();
      return true;
    },
    open() {
      $('groupMe').value = state.name;
      if (state.invite) $('joinCode').value = spaced(state.invite);
      render(); load();
    },
  };
}
