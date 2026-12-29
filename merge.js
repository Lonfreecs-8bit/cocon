// Fusion à trois : « base » est la dernière version commune. Ce que chaque appareil a changé depuis est gardé.
const plain = x => x !== null && typeof x === 'object' && !Array.isArray(x);
export function same(a, b) { // la base de données réordonne les clés : comparer du JSON ne suffit pas
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => same(x, b[i]));
  if (!plain(a) || !plain(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every(k => k in b && same(a[k], b[k]));
}
const idOf = x => x?.id ?? x?.url;
const byId = list => Object.fromEntries((list ?? []).map(x => [idOf(x), x]));

export function merge(base, mine, theirs) {
  if (same(mine, theirs) || same(theirs, base)) return mine;
  if (same(mine, base)) return theirs;
  if (Array.isArray(mine) && Array.isArray(theirs)) {
    const all = mergeKeys(byId(base), byId(mine), byId(theirs));
    return [...new Set([...theirs, ...mine].map(idOf))].filter(id => id in all).map(id => all[id]);
  }
  if (plain(mine) && plain(theirs)) return mergeKeys(plain(base) ? base : {}, mine, theirs);
  return mine ?? theirs; // l'un a supprimé, l'autre a modifié : on garde ce qui existe encore
}
function mergeKeys(base, mine, theirs) {
  const out = {};
  for (const k of new Set([...Object.keys(theirs), ...Object.keys(mine)])) {
    const v = merge(base[k], mine[k], theirs[k]);
    if (v !== undefined) out[k] = v;
  }
  return out;
}

// Les minutes de focus de deux appareils s'additionnent.
function mergeDays(base = {}, mine, theirs) {
  const out = {};
  for (const date of new Set([...Object.keys(theirs), ...Object.keys(mine)])) {
    const b = base[date] ?? {}, m = mine[date] ?? {}, t = theirs[date] ?? {};
    out[date] = { started: !!(m.started || t.started) };
    for (const k of ['focus', 'break', 'timers', 'tasks']) out[date][k] = Math.max(0, (m[k] ?? 0) + (t[k] ?? 0) - (b[k] ?? 0));
  }
  return out;
}

// Le minuteur, le salon, les fonds animés ou personnels et l'écran affiché restent propres à chaque appareil.
export const SHARED = ['name', 'tasks', 'days', 'note', 'sounds', 'habits', 'goals', 'music', 'themes', 'cfg', 'share', 'prefs', 'quotes'];
export const shared = state => structuredClone(Object.fromEntries(SHARED.map(k => [k, state[k]])));

export function mergeState(base, mine, theirs) {
  const out = { ...theirs }; // garde ce qu'une version plus récente de l'app aurait ajouté
  for (const k of SHARED) {
    if (!(k in theirs)) out[k] = mine[k];
    else if (k === 'days') out[k] = mergeDays(base[k], mine[k], theirs[k]);
    else if (k === 'note' && ![mine[k], base[k]].includes(theirs[k]) && mine[k] !== base[k] && mine[k] && theirs[k]) out[k] = `${theirs[k]}\n\n${mine[k]}`; // deux notes modifiées : on garde les deux
    else out[k] = merge(base[k], mine[k], theirs[k]);
  }
  return structuredClone(out);
}
