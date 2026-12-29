// Sons fabriqués par l'appareil : aucun fichier audio, donc hors ligne et libres de droits.
let ctx, master;
const live = {};
const buffers = {};

export function context() { // à appeler depuis un geste, sinon iOS refuse le son
  if (!ctx) {
    if (navigator.audioSession) navigator.audioSession.type = 'playback'; // sonne même en mode silencieux
    ctx = new AudioContext();
    master = ctx.createGain();
    master.connect(ctx.destination);
  }
  ctx.resume();
  return ctx;
}

function noise(kind) {
  if (buffers[kind]) return buffers[kind];
  const rate = ctx.sampleRate, n = rate * 8, fade = rate / 2;
  const buffer = ctx.createBuffer(2, n, rate);
  for (let ch = 0; ch < 2; ch++) {
    const raw = new Float32Array(n + fade);
    let a = 0, b = 0, c = 0, brown = 0;
    for (let i = 0; i < raw.length; i++) {
      const w = Math.random() * 2 - 1;
      if (kind === 'white') raw[i] = w * 0.3;
      else if (kind === 'pink') {
        a = 0.99765 * a + w * 0.099046; b = 0.963 * b + w * 0.2965164; c = 0.57 * c + w * 1.0526913;
        raw[i] = (a + b + c + w * 0.1848) * 0.12;
      } else if (kind === 'brown') { brown = (brown + 0.02 * w) / 1.02; raw[i] = brown * 3; }
      else raw[i] = Math.random() < 0.00012 ? w * 3 : raw[i - 1] * 0.93 || 0; // craquements
    }
    const out = buffer.getChannelData(ch);
    out.set(raw.subarray(0, n));
    for (let i = 0; i < fade; i++) { // fondu entre fin et début : pas de clic à la boucle
      const k = i / fade;
      out[i] = raw[i] * Math.sqrt(k) + raw[n + i] * Math.sqrt(1 - k);
    }
  }
  return buffers[kind] = buffer;
}

const layer = (kind, level, filters = [], wave) => ({ kind, level, filters, wave });
const beat = hz => [{ beat: hz, level: 0.12 }];
export const SOUNDS = {
  rain: ['🌧️', 'Pluie', [layer('pink', 1.1, [['highpass', 700], ['lowpass', 9000]])]],
  ocean: ['🌊', 'Océan', [layer('brown', 1, [['lowpass', 650]], [0.09, 0.6]), layer('pink', 0.3, [['highpass', 900]], [0.09, 0.28])]],
  wind: ['🍃', 'Vent', [layer('pink', 1.8, [['bandpass', 420]], [0.07, 1.1]), layer('brown', 0.5, [['lowpass', 300]])]],
  fire: ['🔥', 'Cheminée', [layer('brown', 0.8, [['lowpass', 380]], [0.3, 0.2]), layer('crackle', 1, [['highpass', 900]])]],
  white: ['🧠', 'Bruit blanc', [layer('white', 0.5)]],
  pink: ['🧠', 'Bruit rose', [layer('pink', 0.9)]],
  brown: ['🧠', 'Bruit brun', [layer('brown', 1.1)]],
  gamma: ['🎧', 'Binaural Gamma', beat(40)],
  beta: ['🎧', 'Binaural Bêta', beat(18)],
  alpha: ['🎧', 'Binaural Alpha', beat(10)],
  theta: ['🎧', 'Binaural Thêta', beat(6)],
  delta: ['🎧', 'Binaural Delta', beat(2.5)],
};

function build(id) {
  const out = ctx.createGain(), nodes = [];
  out.gain.value = 0;
  out.connect(master);
  for (const part of SOUNDS[id][2]) {
    const gain = ctx.createGain();
    gain.gain.value = part.level;
    gain.connect(out);
    if (part.beat) {
      [-1, 1].forEach(side => {
        const osc = ctx.createOscillator(), pan = ctx.createStereoPanner();
        osc.frequency.value = 200 + side * part.beat / 2;
        pan.pan.value = side;
        osc.connect(pan).connect(gain);
        nodes.push(osc);
      });
      continue;
    }
    const source = ctx.createBufferSource();
    source.buffer = noise(part.kind);
    source.loop = true;
    let last = source;
    for (const [type, frequency] of part.filters) {
      const filter = ctx.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = frequency;
      last = last.connect(filter);
    }
    last.connect(gain);
    nodes.push(source);
    if (part.wave) {
      const lfo = ctx.createOscillator(), depth = ctx.createGain();
      [lfo.frequency.value, depth.gain.value] = part.wave;
      lfo.connect(depth).connect(gain.gain);
      nodes.push(lfo);
    }
  }
  nodes.forEach(n => n.start());
  return { out, nodes };
}

// mix = { id: volume de 0 à 1 } ; un objet vide coupe tout.
export function play(mix) {
  if (!ctx && !Object.keys(mix).length) return;
  const now = context().currentTime;
  for (const id of Object.keys(live)) {
    if (id in mix) continue;
    const { out, nodes } = live[id];
    delete live[id];
    out.gain.setTargetAtTime(0, now, 0.15);
    nodes.forEach(n => n.stop(now + 1));
    setTimeout(() => out.disconnect(), 1200);
  }
  for (const [id, volume] of Object.entries(mix)) {
    live[id] ??= build(id);
    live[id].out.gain.setTargetAtTime(volume, now, 0.2);
  }
}

// Sonneries de fin : [note en Hz, départ, durée, volume, forme d'onde]. « clap » = applaudissements.
const run = (notes, gap, length, level = .25, wave = 'sine') => notes.map((hz, i) => [hz, i * gap, length, level, wave]);
const bell = (hz, at, level = .22) => [[hz, at, 1.8, level], [hz * 2.76, at, .7, level * .35], [hz * 5.4, at, .3, level * .15]];
const keys = (hz, at, length = 1.6) => [[hz, at, length, .2, 'triangle'], [hz * 2, at, length * .6, .07], [hz * 3, at, length * .3, .03]];
export const ALERTS = {
  chime: ['🔔', 'Carillon', run([523, 659, 784, 1047], .35, 1.2)],
  sparkle: ['✨', 'Étincelles', run([1568, 2093, 2637, 3136, 2637, 4186], .09, .7, .12)],
  train: ['🚈', 'Arrivée du train', [...run([784, 659, 523], .42, 1.1, .2, 'triangle'), ...run([659, 784], .42, 1.3, .2, 'triangle').map(n => [n[0], n[1] + 1.35, ...n.slice(2)])]],
  jingle: ['🚉', 'Jingle de gare', run([587, 740, 880, 740, 988, 880, 1175], .19, .6, .18, 'triangle')],
  show: ['🎲', 'Jeu télé', [...run([523, 523, 523, 698], .14, .16, .1, 'square'), ...[698, 880, 1047].map(hz => [hz, .62, .7, .07, 'square'])]],
  airport: ['🛫', 'Aéroport', [...bell(554, 0), ...bell(440, .55), ...bell(659, 1.1)]],
  soft: ['☁️', 'Douceur', [[392, 0, 2.4, .2], [494, .3, 2.2, .16], [587, .6, 2.4, .14]]],
  bell: ['🛎️', 'Clochette', [...bell(880, 0), ...bell(1175, .5)]],
  piano: ['🎹', 'Piano', [...keys(262, 0, 2.4), ...keys(330, .22), ...keys(392, .44), ...keys(494, .66), ...keys(587, .88, 2.4)]],
  success: ['🏆', 'Réussite', [...run([392, 523, 659], .13, .25, .16, 'triangle'), ...[523, 659, 784].map(hz => [hz, .42, 1.3, .13, 'triangle'])]],
  level: ['👾', 'Niveau gagné', run([330, 392, 523, 659, 784, 1047], .07, .13, .08, 'square')],
  applause: ['👏', 'Applaudissements', 'clap'],
  none: ['🔕', 'Aucune', []],
};
function clap(out, at) {
  const length = 2.6, n = ctx.sampleRate * length, buffer = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    for (let k = 0; k < 260; k++) { // 260 mains, plus nombreuses au début
      const from = Math.floor(Math.random() ** 1.5 * (n - 1800)), level = .15 + Math.random() * .35;
      for (let i = 0; i < 1800; i++) data[from + i] += (Math.random() * 2 - 1) * level * Math.exp(-i / 260);
    }
  }
  const source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
  source.buffer = buffer;
  filter.type = 'bandpass'; filter.frequency.value = 1500; filter.Q.value = .6;
  gain.gain.setValueAtTime(.55, at + 1.2);
  gain.gain.linearRampToValueAtTime(0, at + length);
  source.connect(filter).connect(gain).connect(out);
  source.start(at);
}
export function chime(id = 'chime', volume = .7) {
  if (!ctx) return;
  ctx.resume();
  const out = ctx.createGain(), at = ctx.currentTime + .02, notes = (ALERTS[id] ?? ALERTS.chime)[2];
  out.gain.value = volume * 1.4;
  out.connect(ctx.destination);
  if (notes === 'clap') return clap(out, at);
  for (const [hz, delay, length, level, wave = 'sine'] of notes) {
    const osc = ctx.createOscillator(), gain = ctx.createGain(), from = at + delay;
    osc.type = wave;
    osc.frequency.value = hz;
    gain.gain.setValueAtTime(0, from);
    gain.gain.linearRampToValueAtTime(level, from + .01); // attaque douce : pas de clic
    gain.gain.exponentialRampToValueAtTime(.0005, from + length);
    osc.connect(gain).connect(out);
    osc.start(from);
    osc.stop(from + length);
  }
}
