// Fonds : dégradés (CSS), couleurs unies, photos et dessins libres, animations, images personnelles.
const $ = id => document.getElementById(id);
export const CATEGORIES = { all: 'Tout', mine: 'Mes images', gradient: 'Dégradés', solid: 'Couleurs unies', animated: 'Animés', land: 'Paysages', nature: 'Nature', city: 'Ville', space: 'Espace', drawn: 'Dessins', abstract: 'Abstrait' };
const group = (cat, list) => Object.fromEntries(Object.entries(list).map(([id, v]) => [id, { cat, ...typeof v === 'string' ? { name: v } : { name: v[0], bg: v[1], ink: v[2] } }]));
export const THEMES = {
  ...group('gradient', { crepuscule: 'Crépuscule', aurore: 'Aurore', lagon: 'Lagon', braise: 'Braise', lavande: 'Lavande', foret: 'Forêt', peche: 'Pêche', nuit: 'Nuit', collines: 'Collines' }),
  ...group('solid', { noir: ['Noir et blanc', '#000000', '#ffffff'], blanc: ['Blanc et noir', '#f7f5f0', '#17161c'], pin: ['Pin et beurre', '#1d3a2f', '#f7e3a1'], cobalt: ['Cobalt et sable', '#1c3fae', '#f0e0c0'], cerise: ['Cerise et rose', '#7d1128', '#ffc2d4'], prune: ['Prune et lilas', '#331a45', '#dcc4ff'], cafe: ['Café et crème', '#38261c', '#f3e3cd'], ciel: ['Ciel et encre', '#bcd9ee', '#14283d'] }),
  ...group('animated', { velours: 'Velours', opale: 'Opale', brume: 'Brume', rayons: 'Rayons', lave: 'Lampe à lave', tourbillon: 'Tourbillon' }),
  ...group('land', { jetee: 'Jetée', montagne: 'Montagne de nuit', vallee: 'Vallée', canyon: 'Grand Canyon', dunes: 'Dunes', etoiles: 'Pluie d’étoiles', boreale: 'Aurore boréale', lac: 'Lac', reflets: 'Reflets', antilope: 'Antelope Canyon' }),
  ...group('nature', { fougeres: 'Fougères', dahlia: 'Dahlia', myosotis: 'Myosotis', the: 'Champs de thé', meduse: 'Méduse', plage: 'Plage' }),
  ...group('city', { singapour: 'Singapour', boston: 'Boston', pont: 'Pont de nuit', colisee: 'Colisée' }),
  ...group('space', { terre: 'Terre de nuit', saturne: 'Saturne', nebuleuse: 'Nébuleuse', lune: 'Pleine lune' }),
  ...group('drawn', { chambre: 'Chambre', vaisseau: 'Vaisseau', grotte: 'Grotte', marin: 'Sous la mer', bois: 'Sous-bois', estampe: 'Grande vague' }),
  ...group('abstract', { vagues: 'Vagues de minuit', facade: 'Façade', ecailles: 'Écailles', spirale: 'Spirale' }),
};
const isLocal = id => id.startsWith('moi-') || THEMES[id]?.cat === 'animated'; // jamais synchronisés

// Images personnelles : elles restent dans la base locale de cet appareil.
let opening;
const base = () => opening ??= new Promise((ok, no) => {
  const r = indexedDB.open('cocon-fonds', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('images');
  r.onsuccess = () => ok(r.result);
  r.onerror = () => { opening = null; no(r.error); };
});
async function store(mode, work) {
  const tx = (await base()).transaction('images', mode), r = work(tx.objectStore('images'));
  return new Promise((ok, no) => { tx.oncomplete = () => ok(r.result); tx.onerror = tx.onabort = () => no(tx.error); });
}
const mine = new Map(); // id → adresse temporaire de l'image
const ready = (async () => {
  const [keys, blobs] = [await store('readonly', s => s.getAllKeys()), await store('readonly', s => s.getAll())];
  keys.forEach((k, i) => mine.set(k, URL.createObjectURL(blobs[i])));
})().catch(e => console.warn('images', e?.message));

async function shrink(file) { // assez grande pour un iPad Pro, sans remplir l'appareil
  const image = await createImageBitmap(file), k = Math.min(1, 2732 / Math.max(image.width, image.height));
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(image.width * k), height: Math.round(image.height * k) });
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise((ok, no) => canvas.toBlob(b => b ? ok(b) : no(new Error('image')), 'image/jpeg', .85));
}

const colors = list => ({ u_colors: list, u_colorsCount: list.length });
const PAINT = { // réglages des animations de Paper Shaders
  velours: p => [p.warpFragmentShader, { ...colors(['#150a2e', '#4a1a8c', '#b8406f', '#e58a5a']), u_proportion: .4, u_softness: 1, u_shape: 2, u_shapeScale: .1, u_distortion: .25, u_swirl: .8, u_swirlIterations: 8, u_noiseTexture: 1 }, .5],
  opale: p => [p.meshGradientFragmentShader, { ...colors(['#17305e', '#4a7fb5', '#7a5bb0', '#c981a8', '#1d5f73']), u_distortion: .8, u_swirl: .2, u_grainMixer: 0, u_grainOverlay: 0 }, .35],
  brume: p => [p.neuroNoiseFragmentShader, { u_colorFront: '#c9b8ff', u_colorMid: '#4a3a9c', u_colorBack: '#0c0b1a', u_brightness: .05, u_contrast: .3, u_scale: .6 }, .4],
  rayons: p => [p.godRaysFragmentShader, { ...colors(['#ffb46b88', '#ff7a8f77', '#7a5bff66']), u_colorBack: '#140d24', u_colorBloom: '#ff9a5c', u_bloom: .35, u_intensity: .75, u_density: .3, u_spotty: .3, u_midSize: .2, u_midIntensity: .35, u_offsetX: .1, u_offsetY: -.75, u_noiseTexture: 1 }, .35],
  lave: p => [p.metaballsFragmentShader, { ...colors(['#d9573a', '#b8325a', '#d98a45']), u_colorBack: '#250f36', u_count: 12, u_size: .6, u_scale: .9, u_noiseTexture: 1 }, .35],
  tourbillon: p => [p.swirlFragmentShader, { ...colors(['#123a5c', '#1f7a80', '#6fc2a0']), u_colorBack: '#071820', u_bandCount: 4, u_twist: .15, u_center: .2, u_proportion: .5, u_softness: 1, u_noise: .25, u_noiseFrequency: .4 }, .25],
};
async function animate(el, id) {
  const p = await import('./paper.js'), [shader, own, speed] = PAINT[id](p);
  const uniforms = { u_fit: p.ShaderFitOptions.cover, u_scale: 1, u_rotation: 0, u_offsetX: 0, u_offsetY: 0, u_originX: .5, u_originY: .5, u_worldWidth: 0, u_worldHeight: 0, ...own };
  for (const [k, v] of Object.entries(uniforms)) {
    if (Array.isArray(v)) uniforms[k] = v.map(p.getShaderColorFromString);
    else if (typeof v === 'string') uniforms[k] = p.getShaderColorFromString(v);
  }
  if (uniforms.u_noiseTexture) { uniforms.u_noiseTexture = p.getShaderNoiseTexture(); await uniforms.u_noiseTexture.decode(); }
  return new p.ShaderMount(el, shader, uniforms, undefined, speed, 20000, 1, 1.4e6); // image bornée : la batterie passe avant la finesse
}

const picture = (id, small) => mine.get(id) ?? (['gradient', 'solid'].includes(THEMES[id]?.cat) ? null : `fonds/${id}${small || THEMES[id].cat === 'animated' ? '-mini' : ''}.webp`);
function dress(el, id, small) {
  const src = picture(id, small), shade = small || THEMES[id]?.cat === 'animated' ? '' : 'linear-gradient(#0000004d, #0000 22%), radial-gradient(#00000057, #0000001f), ';
  el.dataset.theme = id;
  el.style.background = THEMES[id]?.bg ?? (src ? `${shade}url("${src}") center / cover` : '');
}

export function setupThemes(state, { save, say, pressed }) {
  let target = 'focus', category = 'all', shown = null, turn = 0;
  const known = id => id in THEMES || mine.has(id) ? id : null;
  const of = mode => known(state.local[mode] ?? '') ?? known(state.themes[mode]) ?? 'crepuscule';
  function set(mode, id) {
    if (isLocal(id)) state.local[mode] = id;
    else { delete state.local[mode]; state.themes[mode] = id; }
  }

  // Deux calques en fondu enchaîné ; une photo n'apparaît qu'une fois chargée.
  async function render() {
    await ready;
    const id = of(state.prefs.breakAmbient && state.timer.phase !== 'focus' && state.timer.endAt !== null ? 'ambient' : state.mode);
    const still = state.prefs.still || matchMedia('(prefers-reduced-motion: reduce)').matches, wanted = id + still;
    if (wanted === shown) return;
    shown = wanted;
    const mark = ++turn, theme = THEMES[id], src = picture(id);
    if (src && theme?.cat !== 'animated') await Object.assign(new Image(), { src }).decode().catch(() => {});
    if (mark !== turn) return;
    const [a, b] = document.querySelectorAll('body > .bg'), next = a.classList.contains('show') ? b : a, old = next === a ? b : a;
    next.mount?.dispose(); next.mount = null;
    next.replaceChildren();
    dress(next, id);
    next.classList.add('show');
    old.classList.remove('show');
    setTimeout(() => { if (!old.classList.contains('show')) { old.mount?.dispose(); old.mount = null; old.replaceChildren(); } }, 1300);
    document.body.dataset.shown = id;
    const ink = theme?.ink ?? '#ffffff';
    document.body.style.setProperty('--ink', ink);
    document.body.classList.toggle('photo', !!src);
    document.body.classList.toggle('light', parseInt(ink.slice(1, 3), 16) < 128); // encre sombre : fond clair
    if (theme?.cat === 'animated' && !still) {
      const mount = await animate(next, id).catch(e => { console.warn('animation', e.message); return null; }); // sans WebGL, l'image fixe reste
      if (mark !== turn) mount?.dispose(); else next.mount = mount;
    }
  }

  function library() {
    const id = of(target);
    pressed('#themeModes button', 'target', target);
    pressed('#themeCats button', 'cat', category);
    dress($('preview'), id, true);
    $('preview').style.color = THEMES[id]?.ink ?? '#fff';
    $('preview').querySelector('small').textContent = THEMES[id]?.name ?? 'Mon image';
    const list = [...[...mine.keys()].map(k => [k, { cat: 'mine', name: 'Mon image' }]), ...Object.entries(THEMES)].filter(([, t]) => category === 'all' || t.cat === category);
    $('library').replaceChildren(...list.map(([k, t]) => {
      const box = document.createElement('div'), b = document.createElement('button'), i = document.createElement('i');
      dress(i, k, true);
      b.dataset.theme = k;
      b.setAttribute('aria-pressed', k === id);
      if (t.cat === 'animated') i.append(Object.assign(document.createElement('em'), { textContent: 'Animé' }));
      b.append(i, t.name);
      b.onclick = () => { set(target, k); save(); render(); mark(); };
      box.append(b);
      if (t.cat === 'mine') {
        const del = document.createElement('button');
        del.className = 'soft'; del.textContent = 'Supprimer';
        del.onclick = async () => {
          await store('readwrite', s => s.delete(k));
          URL.revokeObjectURL(mine.get(k)); mine.delete(k);
          for (const mode of Object.keys(state.local)) if (state.local[mode] === k) delete state.local[mode];
          save(); render(); library();
        };
        box.append(del);
      }
      return box;
    }));
    if (category === 'mine' && !list.length) $('library').textContent = 'Ajoute une photo : elle reste sur cet appareil.';
  }
  function mark() { // sans reconstruire la grille, pour ne pas la faire clignoter
    const id = of(target);
    pressed('#library [data-theme]:not(i)', 'theme', id);
    dress($('preview'), id, true);
    $('preview').style.color = THEMES[id]?.ink ?? '#fff';
    $('preview').querySelector('small').textContent = THEMES[id]?.name ?? 'Mon image';
  }
  $('themeCats').append(...Object.entries(CATEGORIES).map(([cat, textContent]) => {
    const b = Object.assign(document.createElement('button'), { className: 'chip', textContent, onclick: () => { category = cat; library(); } });
    b.dataset.cat = cat;
    return b;
  }));
  document.querySelectorAll('#themeModes button').forEach(b => { b.onclick = () => { target = b.dataset.target; library(); }; });
  $('applyAll').onclick = () => { const id = of(target); ['home', 'focus', 'ambient'].forEach(m => set(m, id)); save(); render(); say('Thème appliqué aux trois modes'); };
  $('ownImage').onclick = () => $('ownFile').click();
  $('ownFile').onchange = async () => {
    const [file] = $('ownFile').files;
    $('ownFile').value = '';
    if (!file) return;
    try {
      const blob = await shrink(file), id = `moi-${crypto.randomUUID()}`;
      await store('readwrite', s => s.put(blob, id));
      mine.set(id, URL.createObjectURL(blob));
      set(target, id);
      save(); render(); library();
      say('Image ajoutée. Elle reste sur cet appareil.');
    } catch (e) { console.warn('image', e?.message); say('Cette image n’a pas pu être ajoutée'); }
  };
  function shuffle() { // un tirage reste sur cet appareil : inutile de changer les autres à chaque ouverture
    const cat = state.prefs.random || 'all', pool = [...Object.keys(THEMES), ...mine.keys()].filter(k => k !== of(state.mode) && (cat === 'all' || (THEMES[k]?.cat ?? 'mine') === cat));
    const id = pool[Math.floor(Math.random() * pool.length)];
    if (!id) return say('Aucun thème dans cette catégorie');
    ['home', 'focus', 'ambient'].forEach(m => { state.local[m] = id; });
    save(); render();
  }
  return { render, shuffle, library: async mode => { if (mode) target = mode; await ready; library(); }, ready };
}
