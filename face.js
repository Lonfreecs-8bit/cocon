// Apparence du temps : styles de minuteur, polices et compteurs de sessions.
export const STYLES = { digits: 'Classique', flip: 'Horloge à clapets', bar: 'Barre', gauge: 'Jauge', matrix: 'Points', pie: 'Camembert' };
// « gras » est la police d'origine : ce nom reste pour les réglages déjà enregistrés.
export const FONTS = { gras: 'Cocon Évasée', archivo: 'Gras', leger: 'Léger', doux: 'Doux', bulle: 'Bulle', minleger: 'Minimal léger', minimal: 'Minimal', serif: 'Serif', fin: 'Serif étroit', sport: 'Sport', large: 'Extra large', digital: 'Digital', main: 'Manuscrit' };
export const FLIPS = { nuit: 'Nuit', craie: 'Craie', verre: 'Verre', prune: 'Prune', sapin: 'Sapin', corail: 'Corail' };
export const SIZES = { small: 'Petit', regular: 'Normal', huge: 'Très grand' };
const four = e => [e, e, e, e];
export const TALLIES = {
  dots: ['Points', null], hearts: ['Cœurs', four('❤️')], stars: ['Étoiles', four('⭐️')], tomatoes: ['Tomates', four('🍅')], bolts: ['Éclairs', four('⚡️')], grad: ['Diplômes', four('🎓')],
  flakes: ['Flocons', four('❄️')], snowmen: ['Bonshommes de neige', four('☃️')], xmas: ['Sapins', four('🎄')],
  tree: ['Un arbre pousse', ['🌰', '🌱', '🌿', '🌳']], bloom: ['Une fleur éclot', ['🌱', '🌞', '🌷', '🌸']], study: ['Études', ['📚', '✏️', '🎓', '💼']], space: ['Vers l’espace', ['🧑‍🚀', '🚀', '🌌', '🪐']],
  nyc: ['Voyage à New York', ['🧳', '🛫', '🗽', '🍕']], tokyo: ['Voyage à Tokyo', ['🧳', '🛫', '🗼', '🍣']], beach: ['Vacances à la plage', ['🧳', '🛫', '🛬', '🏖️']], climb: ['Ascension', ['🥾', '⛺️', '🧗', '⛰️']],
  care: ['Soirée cocooning', ['🛁', '🧴', '🍵', '🛌']], meal: ['Repas', ['🥕', '🍣', '🍚', '🍱']], rainbow: ['Après la pluie', ['☁️', '🌧️', '☀️', '🌈']],
};

// Écrit l'heure. En clapets, seul le chiffre qui change est remplacé, et son ancienne valeur bascule.
export function write(el, text, flip) {
  if (el.textContent === text && el.classList.contains('flip') === flip) return;
  el.classList.toggle('flip', flip);
  el.style.setProperty('--n', text.length);
  if (!flip) { el.textContent = text; return; }
  if (el.children.length !== text.length) el.replaceChildren();
  [...text].forEach((char, i) => {
    const old = el.children[i];
    if (old?.textContent === char) return;
    const card = document.createElement('b');
    card.innerHTML = '<span></span>';
    card.firstChild.textContent = char;
    if (char === ':') card.className = 'colon';
    if (!old) { el.append(card); return; }
    const flap = document.createElement('i');
    card.dataset.old = flap.dataset.old = old.textContent;
    flap.dataset.new = char;
    card.classList.add('turn');
    card.append(flap);
    card.onanimationend = e => { if (e.animationName === 'land') { card.classList.remove('turn'); flap.remove(); } };
    old.replaceWith(card);
  });
}

// Progression (part de 0 à 1) sous la forme choisie.
const DOTS = 60;
export function dial(el, style, part) {
  if (el.dataset.style !== style) {
    el.dataset.style = style;
    el.innerHTML = style === 'matrix' ? '<i></i>'.repeat(DOTS)
      : style === 'bar' ? '<div class="meter"><i></i></div>'
      : style === 'gauge' || style === 'pie' ? `<svg viewBox="0 0 100 100" aria-hidden="true">${['track', 'fill'].map(c => `<circle class="${c}" cx="50" cy="50" r="${style === 'pie' ? 24 : 45}" pathLength="1"/>`).join('')}</svg>` : '';
  }
  if (style === 'matrix') { const on = Math.floor(part * DOTS); [...el.children].forEach((dot, i) => dot.classList.toggle('on', i < on)); }
  if (style === 'bar') el.querySelector('i').style.transform = `scaleX(${part})`;
  if (style === 'gauge' || style === 'pie') el.querySelector('.fill').style.strokeDashoffset = 1 - part;
}

const HELLO = {
  morning: ['Bon réveil', 'Belle matinée', 'C’est parti', 'Bonjour'],
  day: ['Bon après-midi', 'On continue', 'Toujours là', 'Bel élan'],
  evening: ['Bonsoir', 'Douce soirée', 'Encore un effort', 'Belle soirée'],
};
export function hello(date, dynamic) {
  const h = date.getHours(), when = h < 5 || h >= 18 ? 'evening' : h < 12 ? 'morning' : 'day';
  return dynamic ? HELLO[when][date.getDate() % 4] : when === 'evening' ? 'Bonsoir' : 'Bonjour';
}

export function confetti() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const layer = document.createElement('div');
  layer.className = 'confetti';
  const colors = ['#8f6bff', '#ff7a8f', '#ffd166', '#4fd1a5', '#5ab8ff'];
  for (let i = 0; i < 90; i++) {
    const bit = document.createElement('i'), way = i % 2 ? 1 : -1, x = way * (120 + Math.random() * innerWidth * .45), up = -innerHeight * (.35 + Math.random() * .5), turn = Math.random() * 900 - 450;
    bit.style.background = colors[i % colors.length];
    bit.style.left = way > 0 ? '0' : '100%';
    layer.append(bit);
    bit.animate([
      { transform: 'none', opacity: 1, easing: 'cubic-bezier(.1, .7, .3, 1)' },
      { transform: `translate(${x * .8}px, ${up}px) rotate(${turn}deg)`, opacity: 1, offset: .35, easing: 'cubic-bezier(.4, 0, .7, 1)' },
      { transform: `translate(${x}px, 60px) rotate(${turn * 2}deg)`, opacity: .9 },
    ], { duration: 2600 + Math.random() * 1400, delay: Math.random() * 250, fill: 'both' });
  }
  document.body.append(layer);
  setTimeout(() => layer.remove(), 4400);
}
