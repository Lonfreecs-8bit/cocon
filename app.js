import { PHASES, ready, start, pause, remaining, elapsed, finish, format, minutes } from './timer.js';
import { log, dayOf, streaks, summary, span, trend, duration, addDays, key } from './stats.js';
import { SOUNDS, context, play, chime } from './sounds.js';

const $ = id => document.getElementById(id);
const all = selector => document.querySelectorAll(selector);
const icon = id => `<svg aria-hidden="true"><use href="#i-${id}"/></svg>`;
const KEY = 'cocon';
const THEMES = {
  crepuscule: 'Crépuscule', aurore: 'Aurore', lagon: 'Lagon', braise: 'Braise', lavande: 'Lavande', foret: 'Forêt',
  peche: 'Pêche', nuit: 'Nuit', collines: 'Collines',
};
const LABELS = { focus: 'Focus', short: 'Pause courte', long: 'Pause longue' };
const MODES = { ambient: 'Ambiance', home: 'Accueil', focus: 'Focus' };
const QUOTES = [
  'Une seule chose à la fois', 'Commence petit, mais commence', 'Le téléphone peut attendre', 'Avance, même lentement',
  'Fait vaut mieux que parfait', 'Ton futur toi te dit merci', 'Respire, puis reprends', 'Vingt-cinq minutes, rien de plus',
  'La régularité bat l’intensité', 'Tu as déjà fait plus dur', 'Un pas suffit pour démarrer', 'Le calme aussi, ça se travaille',
  'Reviens à ce qui compte', 'Se reposer fait partie du travail',
];

function load() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* stockage bloqué ou illisible : valeurs par défaut */ }
  const cfg = {
    focus: minutes(saved.cfg?.focus, 25),
    short: minutes(saved.cfg?.short, 5),
    long: minutes(saved.cfg?.long, 15),
  };
  return {
    name: '', mode: 'focus', tasks: [], days: {}, note: '', clear: true, sounds: {},
    themes: { home: 'crepuscule', focus: 'crepuscule', ambient: 'collines' },
    timer: ready('focus', 0, cfg),
    ...saved, cfg,
  };
}
const state = load();

function say(text) {
  $('status').textContent = text;
  $('status').classList.add('show');
  clearTimeout(say.id);
  say.id = setTimeout(() => $('status').classList.remove('show'), 5000);
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); }
  catch { say('Impossible d’enregistrer sur cet appareil'); }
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
  wake();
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
  const clock = date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  $('clock').textContent = clock;
  $('preview').firstElementChild.textContent = clock;
  $('hello').textContent = date.getHours() >= 18 || date.getHours() < 5 ? 'Bonsoir' : 'Bonjour';
}

// Pastille qui glisse derrière l'option choisie.
function slide(group) {
  const on = group.querySelector('[aria-pressed=true]');
  if (!on?.offsetWidth) return;
  let dot = group.querySelector('.indicator');
  if (!dot) {
    dot = document.createElement('span');
    dot.className = 'indicator';
    group.prepend(dot);
  }
  dot.style.width = `${on.offsetWidth}px`;
  dot.style.height = `${on.offsetHeight}px`;
  dot.style.transform = `translate(${on.offsetLeft}px, ${on.offsetTop}px)`;
}
function pressed(selector, name, value) {
  all(selector).forEach(b => b.setAttribute('aria-pressed', b.dataset[name] === value));
  const group = document.querySelector(selector)?.closest('.segmented');
  if (group) slide(group);
}

// Deux calques de fond en fondu enchaîné.
let shown;
function renderTheme() {
  const theme = THEMES[state.themes[state.mode]] ? state.themes[state.mode] : 'crepuscule';
  if (theme === shown) return;
  const [a, b] = all('.bg'), next = a.classList.contains('show') ? b : a;
  next.dataset.theme = theme;
  next.classList.add('show');
  (next === a ? b : a).classList.remove('show');
  shown = document.body.dataset.shown = theme;
}

function render() {
  const { timer, tasks, mode } = state;
  const running = timer.endAt !== null;
  document.body.dataset.mode = mode;
  document.body.classList.toggle('running', running);
  renderTheme();
  pressed('#modes button', 'mode', mode);
  $('modeName').textContent = MODES[mode];
  pressed('#phases button', 'phase', timer.phase);
  all('#phases button').forEach(b => { b.disabled = running; });
  $('toggle').setAttribute('aria-label', running ? 'Mettre en pause' : 'Démarrer');
  $('phaseName').textContent = LABELS[timer.phase];
  $('rounds').setAttribute('aria-label', `${timer.done} focus sur 4`);
  $('rounds').querySelectorAll('i').forEach((dot, i) => {
    dot.className = i < timer.done ? 'done' : i === timer.done && timer.phase === 'focus' ? 'now' : '';
  });
  const { current } = streaks(state.days, new Date());
  $('streak').textContent = `🔥 ${current}`;
  $('streak').setAttribute('aria-label', `Série de ${plural(current, 'jour')}, ouvrir les statistiques`);
  renderGoal(timer.phase === 'focus' ? tasks.find(t => !t.done) : null);
  tick();
}

function complete(task, done) {
  task.done = done;
  if (done) task.doneAt = Date.now();
  if (task.doneAt) state.days = log(state.days, new Date(task.doneAt), { tasks: done ? 1 : -1 });
  save();
}

function checkbox(task, done) {
  const box = document.createElement('input');
  box.type = 'checkbox';
  box.checked = task.done;
  box.setAttribute('aria-label', `Terminer ${task.text}`);
  box.onchange = () => { complete(task, box.checked); done(); };
  return box;
}

function renderGoal(task) {
  const text = document.createElement('button');
  text.textContent = task ? task.text : state.timer.phase === 'focus' ? 'Sur quoi tu te concentres ?' : 'Respire un peu';
  text.onclick = () => { if (!$('tasks').classList.contains('open')) togglePop('tasks'); };
  $('goal').replaceChildren(...task ? [checkbox(task, () => {
    $('goal').classList.add('leaving'); // la tâche s'efface, puis la suivante arrive
    setTimeout(() => { $('goal').classList.remove('leaving'); renderTasks(); render(); }, 350);
  })] : [], text);
}

function renderTasks() {
  const known = new Set([...all('#list li')].map(li => li.task));
  $('list').replaceChildren(...state.tasks.map(task => {
    const li = document.createElement('li'), text = document.createElement('input'), del = document.createElement('button');
    li.task = task;
    if (known.size && !known.has(task)) li.className = 'new';
    li.classList.toggle('done', task.done);
    text.value = task.text;
    text.maxLength = 200;
    text.setAttribute('aria-label', 'Modifier la tâche');
    text.onkeydown = e => { if (e.key === 'Enter') text.blur(); };
    text.onchange = () => { task.text = text.value.trim() || task.text; text.value = task.text; save(); render(); };
    del.innerHTML = icon('x');
    del.setAttribute('aria-label', `Supprimer ${task.text}`);
    del.onclick = () => { state.tasks = state.tasks.filter(t => t !== task); save(); renderTasks(); render(); };
    li.append(checkbox(task, () => { li.classList.toggle('done', task.done); render(); }), text, del);
    return li;
  }));
}

// Panneaux ancrés au-dessus de leur bouton, un seul à la fois.
function togglePop(id) {
  all('.pop').forEach(pop => {
    const open = pop.id === id && !pop.classList.contains('open');
    pop.classList.toggle('open', open);
    pop.inert = !open;
    document.querySelector(`[data-pop=${pop.id}]`).setAttribute('aria-expanded', open);
  });
  document.body.classList.toggle('pop-open', !!document.querySelector('.pop.open'));
  wake();
}
all('[data-pop]').forEach(b => { b.onclick = () => togglePop(b.dataset.pop); });
document.addEventListener('pointerdown', e => {
  if (document.querySelector('.pop.open') && !e.target.closest('.pop, #bar, #timer, dialog')) togglePop();
});

// Mode épuré : après 4 s sans geste, il ne reste que le temps.
let idle;
function wake(delay = 4000) {
  document.body.classList.remove('clear');
  clearTimeout(idle);
  if (state.clear || delay === 0) idle = setTimeout(() => {
    const busy = document.querySelector('.pop.open, dialog[open]');
    if (state.mode === 'focus' && !busy && (state.timer.endAt !== null || delay === 0)) document.body.classList.add('clear');
  }, delay);
}
let mouse = '';
document.addEventListener('pointermove', e => {
  const at = `${e.clientX},${e.clientY}`; // Chrome émet des mouvements fantômes quand la page change sous la souris
  if (e.pointerType === 'mouse' && at !== mouse) { mouse = at; wake(); }
});
document.addEventListener('pointerup', () => {
  if (document.body.classList.contains('clear')) setTimeout(wake, 60); // sinon ce toucher activerait un bouton caché
  else wake();
});
document.addEventListener('keydown', e => {
  if (e.target.closest('input, textarea, [contenteditable]')) return;
  if (e.key === 'Escape' && document.querySelector('.pop.open')) return togglePop();
  if (e.key === ' ' && !e.target.closest('button') && !$('settings').open) { e.preventDefault(); $('toggle').click(); return; }
  wake();
});
$('clearNow').onclick = () => setTimeout(wake, 80, 0);

$('toggle').onclick = () => {
  context();
  if (state.timer.endAt === null && state.timer.phase === 'focus') state.days = log(state.days, new Date(), { started: true });
  setTimer((state.timer.endAt === null ? start : pause)(state.timer, Date.now()));
};
$('reset').onclick = () => {
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    $('reset').firstElementChild.animate([{ transform: 'none' }, { transform: 'rotate(-360deg)' }], { duration: 700, easing: 'cubic-bezier(.77,0,.175,1)' });
  }
  setTimer(ready(state.timer.phase, state.timer.done, state.cfg));
};
all('#phases button').forEach(b => {
  b.onclick = () => setTimer(ready(b.dataset.phase, state.timer.done % 4, state.cfg));
});
all('#modes button').forEach(b => {
  b.onclick = () => { state.mode = b.dataset.mode; save(); togglePop(); render(); };
});

$('add').onsubmit = e => {
  e.preventDefault();
  const text = $('newTask').value.trim();
  if (!text) return $('newTask').focus();
  state.tasks.push({ text, done: false });
  $('newTask').value = '';
  save(); renderTasks(); render();
  $('list').lastElementChild.scrollIntoView({ block: 'nearest' });
};

$('name').textContent = state.name;
$('name').oninput = () => { state.name = $('name').textContent.trim().slice(0, 40); save(); };
$('name').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('name').blur(); } };
$('name').onblur = () => { $('name').textContent = state.name; };

function newQuote() {
  const others = QUOTES.filter(q => `« ${q} »` !== $('quote').textContent);
  $('quote').textContent = `« ${others[Math.floor(Math.random() * others.length)]} »`;
}
$('quote').onclick = newQuote;

$('note').value = state.note;
function countWords() {
  const words = state.note.trim() ? state.note.trim().split(/\s+/).length : 0;
  $('count').textContent = `${plural(words, 'mot')} · ${plural(state.note.length, 'caractère')}`;
}
$('note').oninput = () => { state.note = $('note').value; countWords(); save(); };
$('clearNotes').onclick = () => {
  if (!state.note || !confirm('Effacer toutes tes notes ?')) return;
  $('note').value = state.note = '';
  countWords(); save();
};

let playing = false; // jamais relancé au démarrage : iOS exige un geste
function renderSounds() {
  const mix = state.sounds;
  play(playing ? mix : {});
  $('playSounds').classList.toggle('on', playing);
  $('playSounds').setAttribute('aria-label', playing ? 'Mettre les sons en pause' : 'Lancer les sons');
  document.querySelector('[data-pop=sounds]').classList.toggle('live', playing);
  all('.tile').forEach(tile => {
    const on = tile.dataset.sound in mix;
    tile.classList.toggle('on', on);
    tile.firstElementChild.setAttribute('aria-pressed', on);
    tile.lastElementChild.disabled = !on;
    if (on) tile.lastElementChild.value = mix[tile.dataset.sound];
  });
  save();
}
$('tiles').append(...Object.entries(SOUNDS).map(([id, [emoji, label]]) => {
  const tile = document.createElement('div');
  tile.className = 'tile';
  tile.dataset.sound = id;
  tile.innerHTML = `<button><span aria-hidden="true">${emoji}</span>${label}</button><input type="range" min="0.05" max="1" step="0.05" value="0.6" aria-label="Volume ${label}">`;
  tile.firstElementChild.onclick = () => {
    if (id in state.sounds) delete state.sounds[id];
    else { state.sounds[id] = 0.6; playing = true; }
    if (!Object.keys(state.sounds).length) playing = false;
    renderSounds();
  };
  tile.lastElementChild.oninput = e => { state.sounds[id] = Number(e.target.value); renderSounds(); };
  return tile;
}));
$('playSounds').onclick = () => { playing = !playing && Object.keys(state.sounds).length > 0; renderSounds(); };
$('clearSounds').onclick = () => { state.sounds = {}; playing = false; renderSounds(); };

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
$('clear').checked = state.clear;
$('clear').onchange = () => { state.clear = $('clear').checked; save(); wake(); };

let target = 'focus';
function renderLibrary() {
  const theme = state.themes[target];
  pressed('#themeModes button', 'target', target);
  pressed('#library button', 'theme', theme);
  $('preview').dataset.theme = theme;
  $('preview').querySelector('small').textContent = THEMES[theme];
}
all('#themeModes button').forEach(b => { b.onclick = () => { target = b.dataset.target; renderLibrary(); }; });
$('library').append(...Object.entries(THEMES).map(([id, label]) => {
  const b = document.createElement('button');
  b.dataset.theme = id;
  b.innerHTML = `<i data-theme="${id}"></i>${label}`;
  b.onclick = () => { state.themes[target] = id; save(); renderLibrary(); renderTheme(); };
  return b;
}));
$('applyAll').onclick = () => {
  for (const mode of Object.keys(MODES)) state.themes[mode] = state.themes[target];
  save(); renderTheme(); say('Thème appliqué aux trois modes');
};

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
for (const option of ['period', 'measure', 'weeks']) {
  all(`#stats [data-${option}]`).forEach(b => {
    b.onclick = () => { view[option] = b.dataset[option]; renderStats(); };
  });
}

function showTab(tab) {
  all('#panes > section').forEach(s => { s.hidden = s.id !== tab; });
  all('[data-tab]').forEach(b => b.setAttribute('aria-pressed', b.dataset.tab === tab));
  $('panes').scrollTop = 0;
  if (tab === 'stats') renderStats();
  if (tab === 'themes') renderLibrary();
}
function openSettings(tab) {
  togglePop();
  target = state.mode;
  $('settings').showModal();
  showTab(tab);
}
all('[data-tab]').forEach(b => { b.onclick = () => showTab(b.dataset.tab); });
$('openSettings').onclick = () => openSettings('themes');
$('streak').onclick = () => openSettings('stats');
$('closeSettings').onclick = () => $('settings').close();
$('settings').onclick = e => { if (e.target === $('settings')) $('settings').close(); };
$('settings').onclose = () => wake();
addEventListener('resize', () => all('.segmented').forEach(slide));

$('fullscreen').hidden = !document.fullscreenEnabled || matchMedia('(display-mode: standalone)').matches;
$('fullscreen').onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) { tick(); syncWakeLock(); }
});
document.addEventListener('focusout', () => scrollTo(0, 0)); // l'iPad laisse la page décalée après le clavier

for (let i = 0; i < 16; i++) {
  const fly = document.createElement('i');
  fly.style.cssText = `left:${Math.random() * 98}%;top:${Math.random() * 90}%;animation-delay:${-Math.random() * 9}s;animation-duration:${7 + Math.random() * 6}s`;
  $('fireflies').append(fly);
}
newQuote();
countWords();
renderSounds();
renderTasks();
render();
syncWakeLock();
wake();
setInterval(tick, 250);
navigator.storage?.persist?.();
navigator.serviceWorker?.register('sw.js');
