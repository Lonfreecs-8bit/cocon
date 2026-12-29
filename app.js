import { PHASES, ready, start, pause, remaining, elapsed, finish, format, minutes } from './timer.js';
import { log, dayOf, streaks, summary, span, trend, duration, addDays, key } from './stats.js';

const $ = id => document.getElementById(id);
const KEY = 'cocon';
const THEMES = { aurore: 'Aurore', braise: 'Braise', lagon: 'Lagon', foret: 'Forêt', lavande: 'Lavande', nuit: 'Nuit' };
const LABELS = { focus: 'Focus', short: 'Pause courte', long: 'Pause longue' };

function load() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* stockage bloqué ou illisible : valeurs par défaut */ }
  const cfg = {
    focus: minutes(saved.cfg?.focus, 25),
    short: minutes(saved.cfg?.short, 5),
    long: minutes(saved.cfg?.long, 15),
  };
  return {
    name: '', mode: 'focus', theme: 'aurore', tasks: [], days: {}, timer: ready('focus', 0, cfg),
    ...saved, cfg,
  };
}
const state = load();

function say(text) {
  $('status').textContent = text;
  clearTimeout(say.id);
  say.id = setTimeout(() => { $('status').textContent = ''; }, 6000);
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); }
  catch { say('Impossible d’enregistrer sur cet appareil'); }
}

let audio;
function unlockAudio() { // iOS n'autorise le son qu'après un geste
  audio ??= new AudioContext();
  audio.resume();
}
function chime() {
  if (!audio) return;
  audio.resume();
  [523, 659, 784, 1047].forEach((freq, i) => {
    const at = audio.currentTime + i * 0.35;
    const osc = audio.createOscillator(), gain = audio.createGain();
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.25, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + 1.2);
    osc.connect(gain).connect(audio.destination);
    osc.start(at);
    osc.stop(at + 1.2);
  });
}

let lock;
async function syncWakeLock() {
  if (state.timer.endAt === null) { lock?.release(); lock = null; return; }
  try {
    if (!lock || lock.released) lock = await navigator.wakeLock.request('screen');
    if (state.timer.endAt === null) lock.release();
  } catch { /* non pris en charge ou refusé (batterie faible) : le minuteur reste juste */ }
}

// Statistiques avec la session en cours. shortcut: une session à cheval sur minuit compte pour son jour de départ.
function daysNow(now = Date.now()) {
  const { timer, days } = state, ms = elapsed(timer, now);
  return ms ? log(days, new Date(timer.endAt - timer.left), { [timer.phase === 'focus' ? 'focus' : 'break']: ms }) : days;
}

function setTimer(timer) {
  state.days = daysNow();
  state.timer = timer;
  save();
  render();
  syncWakeLock();
}

function tick() {
  const now = Date.now();
  if (state.timer.endAt !== null && now >= state.timer.endAt) {
    const ended = state.timer.phase, startedOn = new Date(state.timer.endAt - state.timer.left);
    if (ended === 'focus') state.days = log(state.days, startedOn, { timers: 1 });
    setTimer(finish(state.timer, state.cfg));
    chime();
    say(`${LABELS[ended]} terminé${ended === 'focus' ? '' : 'e'}`);
  }
  const time = format(remaining(state.timer, now));
  $('time').textContent = time;
  document.title = state.timer.endAt === null ? 'Cocon' : `${time} · ${LABELS[state.timer.phase]}`;
  const date = new Date(now);
  $('clock').textContent = date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  const hello = date.getHours() >= 18 || date.getHours() < 5 ? 'Bonsoir' : 'Bonjour';
  $('greeting').textContent = state.name ? `${hello} ${state.name}` : hello;
}

function pressed(selector, key, value) {
  document.querySelectorAll(selector).forEach(b => b.setAttribute('aria-pressed', b.dataset[key] === value));
}

function render() {
  const { timer, tasks } = state;
  const running = timer.endAt !== null;
  document.body.dataset.mode = state.mode;
  document.body.dataset.theme = state.theme;
  pressed('#modes button', 'mode', state.mode);
  pressed('#phases button', 'phase', timer.phase);
  pressed('#themes button', 'theme', state.theme);
  document.querySelectorAll('#phases button').forEach(b => { b.disabled = running; });
  $('toggle').textContent = running ? 'Mettre en pause' : timer.left < state.cfg[timer.phase] * 60000 ? 'Reprendre' : 'Démarrer';
  $('rounds').textContent = `${timer.done} session${timer.done > 1 ? 's' : ''} sur 4`;
  $('goal').textContent = timer.phase === 'focus'
    ? tasks.find(t => !t.done)?.text ?? 'Sur quoi tu te concentres ?'
    : 'Respire un peu';
  tick();
}

function renderTasks() {
  $('list').replaceChildren(...state.tasks.map(task => {
    const li = document.createElement('li'), label = document.createElement('label');
    const box = document.createElement('input'), text = document.createElement('span'), del = document.createElement('button');
    box.type = 'checkbox';
    box.checked = task.done;
    box.onchange = () => {
      task.done = box.checked;
      if (task.done) task.doneAt = Date.now();
      if (task.doneAt) state.days = log(state.days, new Date(task.doneAt), { tasks: task.done ? 1 : -1 });
      save(); render();
    };
    text.textContent = task.text;
    del.textContent = 'Supprimer';
    del.setAttribute('aria-label', `Supprimer ${task.text}`);
    del.onclick = () => { state.tasks = state.tasks.filter(t => t !== task); save(); renderTasks(); render(); };
    label.append(box, text);
    li.append(label, del);
    return li;
  }));
}

$('toggle').onclick = () => {
  unlockAudio();
  if (state.timer.endAt === null && state.timer.phase === 'focus') state.days = log(state.days, new Date(), { started: true });
  setTimer((state.timer.endAt === null ? start : pause)(state.timer, Date.now()));
};
$('reset').onclick = () => setTimer(ready(state.timer.phase, state.timer.done, state.cfg));
document.querySelectorAll('#phases button').forEach(b => {
  b.onclick = () => setTimer(ready(b.dataset.phase, state.timer.done % 4, state.cfg));
});
document.querySelectorAll('#modes button').forEach(b => {
  b.onclick = () => { state.mode = b.dataset.mode; save(); render(); };
});

$('add').onsubmit = e => {
  e.preventDefault();
  const text = $('newTask').value.trim();
  if (!text) return;
  state.tasks.push({ text, done: false });
  $('newTask').value = '';
  save(); renderTasks(); render();
};

$('name').value = state.name;
$('name').oninput = () => { state.name = $('name').value.trim(); save(); tick(); };
PHASES.forEach(phase => {
  $(phase).value = state.cfg[phase];
  $(phase).onchange = () => {
    const { timer, cfg } = state;
    const untouched = timer.phase === phase && timer.endAt === null && timer.left === cfg[phase] * 60000;
    cfg[phase] = minutes($(phase).value, cfg[phase]);
    $(phase).value = cfg[phase];
    if (untouched) state.timer = ready(phase, timer.done, cfg); // une session entamée garde sa durée
    save(); render();
  };
});
$('themes').append(...Object.entries(THEMES).map(([id, label]) => {
  const b = document.createElement('button');
  b.className = 'swatch';
  b.dataset.theme = id;
  b.textContent = label;
  b.onclick = () => { state.theme = id; save(); render(); };
  return b;
}));

$('openTasks').onclick = () => $('tasks').showModal();

const view = { period: '1', measure: 'focus', weeks: '26' };
const CARDS = [
  ['Série en cours', '#b3261e', '#cf5a12', 'M12 3c1 4 6 6 6 11a6 6 0 0 1-12 0c0-2 1-4 2-5 1 2 2 2 2 2 1-3 0-5 2-8z'],
  ['Temps de focus', '#a34a00', '#a86f00', 'M13 2 4 14h7l-1 8 9-12h-7z'],
  ['Score de focus', '#3a1a8c', '#6a3fd6', 'M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c1 1 1 1.5 1 2.5h6c0-1 0-1.5 1-2.5A6 6 0 0 0 12 3z'],
  ['Tâches terminées', '#0d5a2a', '#14803f', 'M4 6l2 2 3-4M4 16l2 2 3-4M13 7h7M13 17h7'],
  ['Minuteurs', '#0b3f94', '#0a78b0', 'M12 5a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 9v4l2 2M10 2h4'],
  ['Temps de pause', '#a3105f', '#c2417f', 'M4 9h12v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM16 11h2a2 2 0 0 1 0 5h-2M8 3v3M12 3v3'],
];
const shortDate = d => d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
const plural = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`;

function renderStats() {
  const days = daysNow(), today = new Date();
  const length = view.period === 'all' ? span(days, today) : Number(view.period);
  const now = summary(days, today, length), before = summary(days, addDays(today, -length), length);
  const streak = streaks(days, today);
  const past = view.period === 'all' ? () => '' : text => `${length === 1 ? 'Hier' : 'Avant'} : ${text}`;
  const values = [
    [plural(streak.current, 'jour'), `Record : ${plural(streak.longest, 'jour')}`],
    [duration(now.focus), past(duration(before.focus))],
    [now.score, past(before.score)],
    [now.tasks, past(before.tasks)],
    [now.timers, past(before.timers)],
    [duration(now.break), past(duration(before.break))],
  ];
  // Que des nombres et des textes fixes ici : aucun texte saisi, innerHTML est sûr.
  $('cards').innerHTML = CARDS.map(([title, from, to, icon], i) => `<div class="card" style="--from:${from};--to:${to}">
    <h3>${title}</h3><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icon}"/></svg>
    <strong>${values[i][0]}</strong><small>${values[i][1]}</small></div>`).join('');
  pressed('#periods button', 'period', view.period);
  pressed('[data-measure]', 'measure', view.measure);
  pressed('[data-weeks]', 'weeks', view.weeks);
  renderCalendar(days, today);
  renderTrend(trend(days, today, length));
}

function renderCalendar(days, today) {
  const { measure } = view, byTime = measure === 'focus';
  const monday = addDays(today, -((today.getDay() + 6) % 7)), first = addDays(monday, -7 * (view.weeks - 1));
  const show = n => byTime ? duration(n) : plural(n, 'minuteur');
  const steps = byTime ? [1, 30, 90, 180].map(m => m * 60000) : [1, 2, 4, 7];
  const cells = [];
  let active = 0;
  for (let d = first; key(d) <= key(today); d = addDays(d, 1)) {
    const value = dayOf(days, d)[measure], cell = document.createElement('i');
    if (value) active++;
    cell.dataset.level = steps.filter(s => value >= s).length;
    cell.title = `${shortDate(d)} : ${show(value)}`;
    cell.onclick = () => { $('calendarInfo').textContent = cell.title; };
    cells.push(cell);
  }
  $('calendar').replaceChildren(...cells);
  $('calendar').setAttribute('aria-label', `${plural(active, 'jour')} avec du focus depuis le ${shortDate(first)}`);
  $('calendarInfo').textContent = `${shortDate(first)} – ${shortDate(today)}`;
}

function renderTrend(points) {
  const W = 490, H = 150, top = 24, bottom = 22;
  const max = Math.max(...points.map(p => p.focus));
  const x = i => 12 + i * (W - 24) / (points.length - 1);
  const y = v => H - bottom - (max ? v / max : 0) * (H - top - bottom);
  const label = p => `${key(p.from) === key(p.to) ? '' : `${shortDate(p.from)} – `}${shortDate(p.to)} : ${duration(p.focus)}`;
  const line = points.map((p, i) => `${x(i)},${y(p.focus)}`).join(' ');
  const peak = points.findIndex(p => p.focus === max), last = points.length - 1;
  const anchor = i => i < last / 6 ? 'start' : i > last * 5 / 6 ? 'end' : 'middle';
  $('trend').innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Temps de focus. ${points.filter(p => p.focus).map(label).join(', ') || 'Aucune donnée'}">
    <line class="axis" x1="0" x2="${W}" y1="${H - bottom}" y2="${H - bottom}"/>
    ${max ? `<polygon class="area" points="${x(0)},${H - bottom} ${line} ${x(last)},${H - bottom}"/><polyline class="line" points="${line}"/>
    <text x="${x(peak)}" y="${y(max) - 10}" text-anchor="${anchor(peak)}">${duration(max)}</text><circle id="dot" r="5" cx="${x(peak)}" cy="${y(max)}"/>` : ''}
    <text x="0" y="${H - 4}">${shortDate(points[0].to)}</text><text x="${W}" y="${H - 4}" text-anchor="end">${shortDate(points[last].to)}</text>
    ${points.map((p, i) => `<rect class="hit" x="${x(i) - W / last / 2}" y="0" width="${W / last}" height="${H}"/>`).join('')}</svg>`;
  $('trendInfo').textContent = max ? `Meilleur résultat, ${label(points[peak])}` : 'Lance un premier focus pour voir ta courbe.';
  $('trend').querySelectorAll('.hit').forEach((hit, i) => {
    hit.onpointerenter = hit.onclick = () => {
      $('trendInfo').textContent = label(points[i]);
      $('dot')?.setAttribute('cx', x(i));
      $('dot')?.setAttribute('cy', y(points[i].focus));
    };
  });
}
$('openStats').onclick = () => { renderStats(); $('stats').showModal(); };
for (const option of ['period', 'measure', 'weeks']) {
  document.querySelectorAll(`#stats [data-${option}]`).forEach(b => {
    b.onclick = () => { view[option] = b.dataset[option]; renderStats(); };
  });
}
$('openSettings').onclick = () => $('settings').showModal();
document.querySelectorAll('dialog').forEach(d => {
  d.onclick = e => { if (e.target === d || e.target.matches('[data-close]')) d.close(); };
});

$('fullscreen').hidden = !document.fullscreenEnabled || matchMedia('(display-mode: standalone)').matches;
$('fullscreen').onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) { tick(); syncWakeLock(); }
});

renderTasks();
render();
syncWakeLock();
setInterval(tick, 250);
navigator.storage?.persist?.();
navigator.serviceWorker?.register('sw.js');
