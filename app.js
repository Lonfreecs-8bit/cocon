import { PHASES, ready, start, pause, remaining, elapsed, finish, format, minutes } from './timer.js';
import { log, dayOf, streaks, summary, span, trend, duration, addDays, key } from './stats.js';
import { embed } from './links.js';
import { connect, newCode, readCode } from './rooms.js';
import { setupHabits } from './habits.js';
import { CLIENT_ID, rpc, session, signIn, finishSignIn, signOut, sync } from './account.js';
import { setupGroup, readGroup, avatar } from './groupview.js';
import { daysOf } from './group.js';
import { same, shared } from './merge.js';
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

const defaults = () => ({
  name: '', mode: 'focus', tasks: [], days: {}, note: '', clear: true, sounds: {},
  habits: [], goals: [], music: { url: '', kept: [] }, room: null, synced: null, share: false,
  themes: { home: 'crepuscule', focus: 'crepuscule', ambient: 'collines' },
  cfg: { focus: 25, short: 5, long: 15 },
});
function load() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* stockage bloqué ou illisible : valeurs par défaut */ }
  const cfg = {
    focus: minutes(saved.cfg?.focus, 25),
    short: minutes(saved.cfg?.short, 5),
    long: minutes(saved.cfg?.long, 15),
  };
  const out = { ...defaults(), timer: ready('focus', 0, cfg), ...saved, cfg };
  out.tasks.forEach(t => { t.id ??= crypto.randomUUID(); }); // les tâches d'avant la synchro n'en avaient pas
  return out;
}
const state = load();

function say(text) {
  if ($('status').matches(':popover-open')) $('status').hidePopover();
  $('status').showPopover(); // repasse au-dessus des fenêtres ouvertes
  $('status').textContent = text;
  $('status').classList.add('show');
  clearTimeout(say.id);
  say.id = setTimeout(() => $('status').classList.remove('show'), 5000);
}
function save() {
  syncSoon();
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
  shareTimer();
  group.publish();
}

function endPhase() {
  const ended = state.timer.phase, startedOn = new Date(state.timer.endAt - state.timer.left);
  if (ended === 'focus') state.days = log(state.days, startedOn, { timers: 1 });
  setTimer(finish(state.timer, state.cfg));
  chime();
  say(`${LABELS[ended]} terminé${ended === 'focus' ? '' : 'e'}`);
}

function tick() {
  const now = Date.now();
  if (state.timer.endAt !== null && now >= state.timer.endAt) endPhase();
  const time = format(remaining(state.timer, now));
  $('time').textContent = time;
  if (floating) {
    floating.document.getElementById('t').textContent = time;
    floating.document.getElementById('p').textContent = LABELS[state.timer.phase];
    floating.document.getElementById('b').textContent = state.timer.endAt === null ? 'Démarrer' : 'Pause';
    floating.document.getElementById('b').disabled = following();
  }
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
  all('#phases button').forEach(b => { b.disabled = running || following(); });
  $('toggle').disabled = $('reset').disabled = following();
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
  if (id === 'sounds') slide($('soundTabs'));
  wake();
}
all('[data-pop]').forEach(b => { b.onclick = () => togglePop(b.dataset.pop); });
document.addEventListener('pointerdown', e => {
  if (document.querySelector('.pop.open') && !e.target.closest('.pop, #bar, #timer, #home, dialog')) togglePop();
  if (!e.target.closest('#view, #openView')) toggleView(false);
});

// Mode épuré : après 4 s sans geste, il ne reste que le temps.
let idle;
function wake() {
  document.body.classList.remove('clear');
  clearTimeout(idle);
  if (state.clear) idle = setTimeout(() => {
    const busy = document.querySelector('.pop.open, #view.open, dialog[open]');
    if (state.mode === 'focus' && !busy && state.timer.endAt !== null) document.body.classList.add('clear');
  }, 4000);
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
  if (e.key === 'Escape') toggleView(false);
  if (e.key === 'Escape' && document.querySelector('.pop.open')) return togglePop();
  if (!e.ctrlKey && !e.metaKey && !e.altKey && !document.querySelector('dialog[open]')) {
    if (e.key.toLowerCase() === 'c') { setClear(!state.clear); say(state.clear ? 'Mode épuré activé' : 'Mode épuré coupé'); return; }
    if (e.key.toLowerCase() === 'p' && !$('float').hidden) return $('float').click();
  }
  if (e.key === ' ' && !e.target.closest('button') && !$('settings').open) { e.preventDefault(); $('toggle').click(); return; }
  wake();
});

function toggleView(open) {
  $('view').classList.toggle('open', open);
  $('view').inert = !open;
  $('openView').setAttribute('aria-expanded', open);
}
$('openView').onclick = () => { toggleView(!$('view').classList.contains('open')); wake(); };
function setClear(on) {
  state.clear = $('clear').checked = $('clearView').checked = on;
  save(); wake();
}

// Fenêtre flottante : Chrome et Edge sur PC. Safari n'offre rien d'équivalent aux apps web, le bouton y est masqué.
let floating = null;
$('float').hidden = !('documentPictureInPicture' in window);
$('float').onclick = async () => {
  toggleView(false);
  if (floating) return floating.close();
  try { floating = await documentPictureInPicture.requestWindow({ width: 320, height: 200 }); }
  catch { return say('Le navigateur a refusé la fenêtre flottante'); }
  floating.document.body.innerHTML = `<style>
    @font-face { font-family: Clock; src: url(${new URL('clock.woff2', location.href)}); font-weight: 100 900; font-stretch: 62% 125%; }
    body { margin: 0; height: 100vh; display: grid; place-content: center; justify-items: center; gap: 1vh; background: linear-gradient(150deg, #100f1c 30%, #5b14ad 75%, #d4604f); color: #fff; font: 600 max(12px, 7vh) system-ui, sans-serif; }
    #t { font: 720 min(36vh, 21vw)/1 Clock, sans-serif; font-stretch: 125%; font-variant-numeric: tabular-nums; letter-spacing: -.035em; }
    button { font: inherit; color: inherit; background: #0000004d; border: 0; border-radius: 10px; padding: 1.5vh 5vw; margin-top: 3vh; cursor: pointer; } button:disabled { opacity: .5; }
  </style><span id="p"></span><span id="t"></span><button id="b"></button>`;
  floating.document.getElementById('b').onclick = () => $('toggle').click();
  floating.addEventListener('pagehide', () => { floating = null; });
  tick();
};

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
  state.tasks.push({ id: crypto.randomUUID(), text, done: false });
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
for (const id of ['clear', 'clearView']) {
  $(id).checked = state.clear;
  $(id).onchange = () => setClear($(id).checked);
}

function showSounds(tab) {
  for (const id of ['tiles', 'music']) $(id).hidden = id !== tab;
  $('playSounds').hidden = $('clearSounds').hidden = tab !== 'tiles';
  pressed('#soundTabs button', 'sounds', tab);
}
all('#soundTabs button').forEach(b => { b.onclick = () => showSounds(b.dataset.sounds); });

function loadMusic(url) {
  const found = embed(url);
  if (!found) return say('Ce lien n’est pas reconnu');
  state.music.url = url;
  save();
  const frame = document.createElement('iframe');
  frame.src = found.src;
  frame.height = found.height;
  frame.title = `Lecteur ${found.service}`;
  frame.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture';
  frame.referrerPolicy = 'strict-origin-when-cross-origin'; // YouTube refuse de jouer sans origine
  $('player').replaceChildren(frame);
}
function renderKept() {
  $('kept').replaceChildren(...state.music.kept.map(item => {
    const chip = document.createElement('span'), open = document.createElement('button'), del = document.createElement('button');
    chip.className = 'chip';
    open.textContent = item.name;
    open.onclick = () => { $('musicLink').value = item.url; loadMusic(item.url); };
    del.innerHTML = icon('x');
    del.setAttribute('aria-label', `Retirer ${item.name}`);
    del.onclick = () => { state.music.kept = state.music.kept.filter(k => k !== item); save(); renderKept(); };
    chip.append(open, del);
    return chip;
  }));
}
$('musicForm').onsubmit = e => { e.preventDefault(); loadMusic($('musicLink').value); };
$('keepMusic').onclick = () => {
  const url = $('musicLink').value.trim(), found = embed(url);
  if (!found) return say('Colle d’abord un lien reconnu');
  const name = prompt('Nom de ce favori', found.service)?.trim().slice(0, 40);
  if (!name) return;
  state.music.kept = [...state.music.kept.filter(k => k.url !== url), { name, url }];
  save(); renderKept();
};

// Salons : l'hôte pilote, les autres suivent. Si l'hôte part, chacun reprend la main.
let room = null, people = [], online = false, host = null, grace;
function following() { return !!room && !state.room.host && !!host; }
function shareTimer() {
  if (!room || !state.room.host) return;
  const { phase, done, endAt } = state.timer;
  room.timer({ phase, done, left: remaining(state.timer, Date.now()), running: endAt !== null });
}
function followTimer({ phase, done, left, running }) {
  if (state.room.host) return;
  const now = Date.now(), before = state.timer;
  const same = before.phase === phase && before.done === done && (before.endAt !== null) === running;
  if (same && Math.abs(remaining(before, now) - left) < 1500) return;
  if (before.endAt !== null && before.phase !== phase && remaining(before, now) < 3000) endPhase(); // l'hôte a fini juste avant nous
  if (running && phase === 'focus') state.days = log(state.days, new Date(), { started: true });
  setTimer({ phase, done, left, endAt: running ? now + left : null });
}
function enterRoom(info) {
  leaveRoom();
  state.room = info;
  save();
  room = connect(info.code, { name: state.name, host: info.host, room: info.name }, {
    status(up) { online = up; renderRoom(); },
    people(list) {
      const grew = list.length > people.length;
      people = list;
      const now = list.find(p => p.host);
      clearTimeout(grace);
      if (now) {
        if (now.key !== host?.key && !state.room.host) room.ask(); // un hôte qui arrive ou revient : on se recale
        host = now;
        if (!state.room.host) state.room.name = host.room;
      } else if (host) grace = setTimeout(() => { host = null; renderRoom(); render(); }, 6000); // coupure brève : on ne lâche pas tout de suite
      if (grew) shareTimer(); // le nouveau venu reçoit l'état du minuteur
      renderRoom(); render();
    },
    timer: followTimer,
    ask: shareTimer,
  });
  renderRoom();
}
function leaveRoom() {
  room?.leave();
  clearTimeout(grace);
  room = null; people = []; online = false; host = null; state.room = null;
  save(); renderRoom(); render();
}
const roomLink = () => `${location.origin}${location.pathname}#salon=${state.room.code}`;
const face = person => avatar(person.name);
function renderRoom() {
  const inside = !!room;
  $('lobby').hidden = inside;
  $('inRoom').hidden = $('roomPill').hidden = !inside;
  if (!inside) return;
  const name = state.room.name || 'Salon';
  $('roomTitle').textContent = name;
  $('roomState').textContent = !online ? 'Connexion en cours…' : state.room.host ? 'Tu es l’hôte : ton minuteur est celui de tout le monde.'
    : host ? `${host.name} pilote le minuteur.` : 'L’hôte n’est pas là. Tu gardes la main sur ton minuteur.';
  $('roomLink').value = roomLink();
  $('people').replaceChildren(...people.map(p => {
    const li = document.createElement('li'), label = document.createElement('span'), role = document.createElement('small');
    label.textContent = p.name + (p.me ? ' (toi)' : '');
    role.textContent = p.host ? 'Hôte' : '';
    li.append(face(p), label, role);
    return li;
  }));
  $('faces').replaceChildren(...people.slice(0, 4).map(face));
  $('roomLabel').textContent = online ? `${name} · ${people.length}` : 'Connexion…';
}
function takeName() {
  const name = $('roomMe').value.trim();
  if (!name) { $('roomMe').focus(); say('Écris d’abord ton prénom'); return false; }
  state.name = $('name').textContent = name;
  save();
  context(); // ce geste autorise la sonnerie, même si c'est l'hôte qui lance le minuteur
  return true;
}
$('hostForm').onsubmit = e => {
  e.preventDefault();
  if (takeName()) enterRoom({ code: newCode(), host: true, name: $('roomName').value.trim() || `Salon de ${state.name}`, at: Date.now() });
};
$('joinForm').onsubmit = e => {
  e.preventDefault();
  const code = readCode($('roomCode').value);
  if (!code) return say('Ce lien ou ce code n’est pas valide');
  if (takeName()) enterRoom({ code, host: false, name: '', at: Date.now() });
};
$('leaveRoom').onclick = leaveRoom;
$('shareRoom').onclick = async () => {
  try {
    if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ title: `Cocon : ${state.room.name}`, url: roomLink() });
    else { await navigator.clipboard.writeText(roomLink()); say('Lien copié'); }
  } catch (e) { if (e.name !== 'AbortError') $('roomLink').select(); }
};
$('roomPill').onclick = () => openSettings('rooms');
setInterval(shareTimer, 20000);

// Compte et synchro
let syncTimer, syncing = false, again = false, syncedAt = 0, syncState = '';
function syncSoon(delay = 3000) {
  if (syncing) again = true;
  if (!session()) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(syncNow, delay);
}
async function syncNow() {
  clearTimeout(syncTimer);
  if (syncing || !session()) return;
  syncing = true; again = false;
  renderAccount();
  try {
    const result = await sync(state, defaults(), {
      busy: () => !document.hidden && document.activeElement?.matches('input:not([type=checkbox], [type=range]), textarea, [contenteditable]'),
      apply(next, synced) {
        const changed = !same(next, shared(state));
        if (changed) Object.assign(state, next);
        state.synced = synced;
        try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { say('Impossible d’enregistrer sur cet appareil'); }
        if (changed) refresh();
      },
    });
    syncState = '';
    if (result === 'done') { syncedAt = Date.now(); group.publish(); }
    if (result === 'off') say('Tu es déconnecté. Reconnecte-toi pour synchroniser.');
    if (result === 'later') again = true;
  } catch (e) {
    console.warn('synchro', e.message);
    syncState = navigator.onLine ? 'La synchro a échoué. Nouvel essai dans une minute.' : 'Hors ligne. La synchro reprendra avec internet.';
  }
  syncing = false;
  renderAccount();
  if (again && !syncState) syncSoon(10000);
}
function refresh() { // réaffiche tout ce qui vient d'un autre appareil
  const { timer, cfg } = state;
  // les champs portent encore l'ancienne durée : une session pas commencée prend la nouvelle, une session entamée garde la sienne
  if (timer.endAt === null && !following() && timer.left === $(timer.phase).value * 60000) state.timer = ready(timer.phase, timer.done, cfg);
  PHASES.forEach(p => { $(p).value = cfg[p]; });
  $('name').textContent = state.name;
  $('note').value = state.note;
  if (!$('player').firstChild) $('musicLink').value = state.music.url;
  if (!Object.keys(state.sounds).length) playing = false;
  countWords(); renderSounds(); renderTasks(); renderKept(); renderHabits(); renderTheme(); render();
  if ($('settings').open && !$('themes').hidden) renderLibrary();
  if ($('settings').open && !$('stats').hidden) renderStats();
}
function renderAccount() {
  const s = session();
  $('signedOut').hidden = !!s;
  $('signedIn').hidden = !s;
  if (!s) return;
  $('email').textContent = s.email;
  $('syncState').textContent = syncing ? 'Synchronisation…' : syncState || (syncedAt ? `À jour. Dernière synchro à ${new Date(syncedAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}.` : 'Synchro en attente…');
}
function openLogin() {
  $('loginText').textContent = state.invite ? 'On t’attend dans un groupe. Connecte-toi pour le rejoindre.' : 'Connecte-toi une fois, retrouve tout en un clin d’œil.';
  $('settings').close();
  $('login').showModal();
  state.welcomed = true;
  save();
}
$('login').onclose = () => wake();
$('skipLogin').onclick = () => $('login').close();
all('[data-login]').forEach(b => { b.onclick = openLogin; });
const group = setupGroup(state, {
  save, say, pressed, openLogin,
  openMember: id => { viewed = id; showTab('stats'); },
  joinRoom(code) {
    state.name ||= group.member(state.synced?.id)?.name ?? 'Invité';
    context();
    enterRoom({ code, host: false, name: '', at: Date.now() });
    $('settings').close();
  },
});
$('openGroup').onclick = () => openSettings('group');
$('backToGroup').onclick = () => showTab('group');
$('kick').onclick = async () => { if (await group.kick(group.member(viewed))) showTab('group'); };
$('cheerRow').append(...['👏', '🔥', '💪', '☕'].map(kind => {
  const b = document.createElement('button');
  b.className = 'chip';
  b.textContent = kind;
  b.setAttribute('aria-label', `Envoyer ${kind}`);
  b.onclick = () => group.cheer(viewed, kind);
  return b;
}));
$('signIn').onclick = signIn;
$('signOut').onclick = () => { signOut(); renderAccount(); group.load(); say('Déconnecté. Tes données restent sur cet appareil.'); };
$('deleteAccount').onclick = async () => {
  if (!confirm('Supprimer ton compte et tout ce qui est en ligne ? Tu quittes aussi ton groupe. Les données de cet appareil restent.')) return;
  try { await rpc('cocon_delete_me', {}); } catch (e) { console.warn('suppression', e.message); return say('La suppression a échoué. Réessaie avec internet.'); }
  signOut(); state.synced = null; save();
  renderAccount(); group.load(); say('Compte supprimé');
};
$('syncNow').onclick = syncNow;
addEventListener('online', () => syncNow());
setInterval(() => { if (!document.hidden) syncNow(); }, 60000);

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

let viewed = null; // membre du groupe dont on regarde les stats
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
  const member = viewed && group.member(viewed), today = new Date();
  if (viewed && !member) viewed = null;
  const days = member ? daysOf(member, Date.now()) : daysNow();
  $('statsTitle').textContent = member ? `Stats de ${member.name}` : 'Stats';
  $('statsIntro').textContent = member ? member.me ? 'Voilà ce que le groupe voit de toi.' : 'Sous chaque chiffre, le tien sur la même période.' : 'Vois comment tu travailles au fil du temps.';
  $('backToGroup').hidden = !member;
  $('cheerRow').hidden = !member || member.me;
  $('kick').hidden = !member || member.me || !group.mine();
  renderTheirs(member?.extra);
  const length = view.period === 'all' ? span(days, today) : Number(view.period);
  const own = daysNow(), rival = member && !member.me;
  const now = summary(days, today, length), before = rival ? summary(own, today, length) : summary(days, addDays(today, -length), length);
  const streak = streaks(days, today);
  const past = rival ? text => `Toi : ${text}` : view.period === 'all' ? () => '' : text => `${length === 1 ? 'Hier' : 'Avant'} : ${text}`;
  const values = [
    [plural(streak.current, 'jour'), rival ? past(plural(streaks(own, today).current, 'jour')) : `Record : ${plural(streak.longest, 'jour')}`],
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

function renderTheirs(extra) {
  const rows = [...extra?.goals ?? [], ...extra?.habits ?? []].map(x => {
    const li = document.createElement('li'), name = document.createElement('span'), state = document.createElement('small');
    name.textContent = `${x.emoji} ${x.name}`;
    state.textContent = x.reached ? 'Atteint' : x.target ? `${x.done} sur ${x.target} cette semaine${x.today ? ', fait aujourd’hui' : ''}` : x.date ? `Pour le ${shortDate(new Date(`${x.date}T00:00`))}` : 'En cours';
    li.append(name, state);
    return li;
  });
  $('theirs').hidden = !rows.length;
  $('theirList').replaceChildren(...rows);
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
  if (tab === 'account') renderAccount();
  if (tab === 'group') group.open();
  if (tab === 'rooms') $('roomMe').value = state.name;
}
function openSettings(tab) {
  togglePop();
  target = state.mode;
  $('settings').showModal();
  showTab(tab);
}
all('[data-tab]').forEach(b => { b.onclick = () => { viewed = null; showTab(b.dataset.tab); }; });
$('openSettings').onclick = () => openSettings('themes');
$('streak').onclick = () => { viewed = null; openSettings('stats'); };
$('closeSettings').onclick = () => $('settings').close();
$('settings').onclick = e => { if (e.target === $('settings')) $('settings').close(); };
$('settings').onclose = () => wake();
addEventListener('resize', () => all('.segmented').forEach(slide));

$('fullscreen').hidden = !document.fullscreenEnabled || matchMedia('(display-mode: standalone)').matches;
$('fullscreen').onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) { tick(); syncWakeLock(); room?.wake(); renderHabits(); }
  syncNow(); // en partant comme en revenant
  if (!document.hidden) group.load();
});
document.addEventListener('focusout', () => scrollTo(0, 0)); // l'iPad laisse la page décalée après le clavier

for (let i = 0; i < 16; i++) {
  const fly = document.createElement('i');
  fly.style.cssText = `left:${Math.random() * 98}%;top:${Math.random() * 90}%;animation-delay:${-Math.random() * 9}s;animation-duration:${7 + Math.random() * 6}s`;
  $('fireflies').append(fly);
}
const renderHabits = setupHabits(state, save);
showSounds('tiles');
renderKept();
$('musicLink').value = state.music.url;
newQuote();
countWords();
renderSounds();
renderTasks();
render();
syncWakeLock();
wake();
setInterval(tick, 250);
document.querySelector('[data-tab=account]').hidden = document.querySelector('[data-tab=group]').hidden = $('openGroup').hidden = !CLIENT_ID;
const returned = location.hash;
finishSignIn(returned).then(s => {
  if (s) { openSettings(state.invite ? 'group' : 'account'); say(`Connecté avec ${s.email}`); }
  else if (CLIENT_ID && !session() && (!state.welcomed || state.invite)) openLogin();
  else if (state.invite) openSettings('group');
}, e => {
  console.warn('connexion', e.message);
  openLogin();
  say(e.message === 'access_denied' ? 'Connexion annulée' : 'La connexion a échoué. Réessaie.');
}).then(syncNow).then(group.load);
if (/groupe=/.test(returned)) { state.invite = readGroup(returned); history.replaceState(null, '', location.pathname); save(); }
if (/[#&]state=/.test(returned)) history.replaceState(null, '', location.pathname); // le jeton ne reste pas dans l'adresse
const invited = readCode(returned);
if (invited) {
  history.replaceState(null, '', location.pathname);
  state.room = null;
  openSettings('rooms');
  $('roomCode').value = invited;
} else if (state.room && Date.now() - state.room.at < 12 * 3600000) enterRoom(state.room);
else state.room = null;
navigator.storage?.persist?.();
navigator.serviceWorker?.register('sw.js');
