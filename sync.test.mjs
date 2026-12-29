import assert from 'node:assert/strict';
// Faux serveur : une ligne par compte, écrite seulement si « rev » n'a pas bougé, comme Supabase.
const box = {}, rows = {};
let who = 'A', cut = '', before = null;
globalThis.localStorage = { getItem: k => box[k] ?? null, setItem: (k, v) => { box[k] = v; }, removeItem: k => { delete box[k]; } };
globalThis.fetch = async (url, { method = 'GET', body } = {}) => {
  const answer = (data, status = 200) => ({ ok: status < 400, status, json: async () => structuredClone(data), text: async () => '' });
  if (method === 'GET') return answer(rows[who] ? [rows[who]] : []);
  if (cut === 'avant') throw new Error('réseau');
  before?.(); before = null;
  const next = JSON.parse(body), rev = Number(url.match(/&rev=eq\.(\d+)/)?.[1]);
  if (method === 'POST' && rows[who]) return answer({}, 409);
  if (method === 'PATCH' && rows[who].rev !== rev) return answer([]);
  rows[who] = { rev: next.rev, data: next.data };
  if (cut === 'après') throw new Error('réseau');
  return answer([{ rev: next.rev }]);
};
const { sync } = await import('./account.js');
const login = id => { who = id; box['cocon-session'] = JSON.stringify({ access: 'x', refresh: 'x', until: 9e15, id }); };
const defaults = () => ({ name: '', tasks: [], days: {}, note: '', sounds: {}, habits: [], goals: [], music: { url: '', kept: [] }, themes: {}, cfg: {}, share: false, prefs: {}, quotes: [], synced: null, sent: null });
const go = state => sync(state, defaults(), { busy: () => false, keep() {}, apply(next, synced) { Object.assign(state, next, { synced, sent: null }); } });
const focus = (state, n) => { state.days = { d: { focus: (state.days.d?.focus ?? 0) + n, break: 0, timers: 0, tasks: 0, started: true } }; };
const total = state => state.days.d?.focus ?? 0;

login('A');
const pc = defaults(), ipad = defaults();
focus(pc, 10); await go(pc); await go(ipad);
assert.equal(total(ipad), 10);

// Réponse perdue après l'écriture : rien ne compte double, même si l'autre appareil a écrit depuis.
focus(pc, 5); cut = 'après'; await assert.rejects(go(pc)); cut = '';
focus(ipad, 3); await go(ipad);
await go(pc); await go(pc);
assert.equal(total(pc), 18); assert.equal(rows.A.data.days.d.focus, 18);
// Requête jamais arrivée : rien ne se perd.
focus(pc, 2); cut = 'avant'; await assert.rejects(go(pc)); cut = '';
await go(pc); await go(ipad);
assert.equal(total(ipad), 20);
// Deux appareils écrivent en même temps : le second refusionne.
focus(pc, 1); focus(ipad, 4);
before = () => { rows.A = { rev: rows.A.rev + 1, data: { ...rows.A.data, days: { d: { ...rows.A.data.days.d, focus: 24 } } } }; };
assert.equal(await go(pc), 'done');
assert.equal(total(pc), 25);

// Autre compte sur le même appareil : il ne reçoit rien du premier, et le premier retrouve tout, même le non envoyé.
pc.note = 'privé'; await go(pc); pc.note = 'privé, pas encore envoyé';
login('B'); await go(pc);
assert.equal(pc.note, ''); assert.equal(total(pc), 0); assert.equal(rows.B.data.note, '');
pc.note = 'à B'; await go(pc);
login('A'); await go(pc);
assert.equal(total(pc), 25); assert.equal(pc.note, 'privé, pas encore envoyé');
assert.equal(rows.B.data.note, 'à B');
// Première connexion : les données déjà sur l'appareil montent dans le compte.
login('C'); const neuf = defaults(); neuf.note = 'avant le compte'; await go(neuf);
assert.equal(rows.C.data.note, 'avant le compte');
console.log('synchro ok');
