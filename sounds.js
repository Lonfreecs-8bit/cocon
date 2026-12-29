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

export function chime() {
  if (!ctx) return;
  ctx.resume();
  [523, 659, 784, 1047].forEach((freq, i) => {
    const at = ctx.currentTime + i * 0.35;
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.25, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + 1.2);
    osc.connect(gain).connect(ctx.destination);
    osc.start(at);
    osc.stop(at + 1.2);
  });
}
