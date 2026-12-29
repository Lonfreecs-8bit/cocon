import assert from 'node:assert/strict';
import { board, daysOf, cleanDays, weekly, receive, onAir } from './group.js';
const H = 36e5, now = new Date(2026, 11, 30, 15).getTime(); // mercredi
const d = (focus, more) => ({ focus, break: 0, timers: 1, tasks: 0, started: true, ...more });
const a = { id: 'a', name: 'A', days: { '2026-12-30': d(H), '2026-12-28': d(2 * H), '2026-12-24': d(9 * H) }, live: null, until: 0 };
const b = { id: 'b', name: 'B', days: { '2026-12-30': d(H) }, live: { phase: 'focus', run: 2 * H }, until: now + H };
assert.equal(daysOf(b, now)['2026-12-30'].focus, 2 * H); // 1 h finie + 1 h en cours
assert.equal(daysOf(b, now + 9 * H)['2026-12-30'].focus, 3 * H); // jamais plus que la durée prévue
assert.equal(onAir(b, now), 'focus'); assert.equal(onAir(b, now + 2 * H), null);
assert.deepEqual(board([a, b], '1', 'focus', now).map(r => [r.m.id, r.rank, r.value]), [['b', 1, 2 * H], ['a', 2, H]]);
assert.deepEqual(board([a, b], 'week', 'focus', now).map(r => [r.m.id, r.value]), [['a', 3 * H], ['b', 2 * H]]); // le jeudi d'avant ne compte pas
assert.equal(board([a, a], '1', 'focus', now)[1].rank, 1); // ex aequo
const w = weekly([a, b], now);
assert.equal(w.together, 5 * H); assert.equal(w.champion.m.id, 'a'); assert.equal(w.champion.focus, 9 * H);
assert.equal(weekly([b], now).champion, null);
assert.deepEqual(cleanDays({ x: d(1), '2026-01-01': { focus: '<b>', timers: -4, tasks: 1e9, started: 'oui' } }), { '2026-01-01': { focus: 0, break: 0, timers: 0, tasks: 999, started: false } });
const one = receive({ id: 1, members: [{ id: 'a', name: 'A', days: { '2026-12-30': d(5) }, live: { phase: 'focus', run: 9, left: 1000 } }] }, null, now);
assert.equal(one.members[0].until, now + 1000);
assert.equal(receive({ id: 1, members: [{ id: 'a', name: 'A', days: null, live: null }] }, one, now).members[0].days['2026-12-30'].focus, 5); // historique gardé
assert.equal(receive(null, one, now), null);
console.log('groupe ok');
