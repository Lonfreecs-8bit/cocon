import { PHASES, ready, start, pause, remaining, finish, format, minutes } from './timer.js';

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
    name: '', mode: 'focus', theme: 'aurore', tasks: [], timer: ready('focus', 0, cfg),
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

function setTimer(timer) {
  state.timer = timer;
  save();
  render();
  syncWakeLock();
}

function tick() {
  const now = Date.now();
  if (state.timer.endAt !== null && now >= state.timer.endAt) {
    const ended = state.timer.phase;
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
    box.onchange = () => { task.done = box.checked; save(); render(); };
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
    setTimer(untouched ? ready(phase, timer.done, cfg) : timer); // une session entamée garde sa durée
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
