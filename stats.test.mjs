import assert from 'node:assert/strict';
import { log, streaks, score, summary, trend, span, duration, dayOf } from './stats.js';
import { ready, start, pause, elapsed } from './timer.js';
const D = (m, d) => new Date(2026, m - 1, d, 12);
const M = 60000;
// jeudi 3, vendredi 4, (week-end), lundi 7 : série de 3 ; mardi 8 pas encore commencé
let days = {};
for (const d of [3, 4, 7]) days = log(days, D(12, d), { started: true });
assert.deepEqual(streaks(days, D(12, 8)), { current: 3, longest: 3 });
assert.deepEqual(streaks(days, D(12, 9)), { current: 0, longest: 3 });
assert.deepEqual(streaks({}, D(12, 9)), { current: 0, longest: 0 });
// heure d'été : aucun jour perdu ni doublé
let dst = {};
for (let d = 23; d <= 31; d++) dst = log(dst, D(3, d), { started: true });
assert.equal(streaks(dst, D(3, 31)).current, 9);
assert.equal(span(dst, D(3, 31)), 9);
assert.equal(score({ focus: 0, break: 0, tasks: 0 }, 0), 0);
assert.equal(score({ focus: 100 * M, break: 20 * M, tasks: 4 }, 0), 100);
assert.equal(score({ focus: 50 * M, break: 0, tasks: 0 }, 7), 32);
days = log(log({}, D(12, 7), { focus: 30 * M, timers: 1 }), D(12, 8), { focus: 10 * M, tasks: 1 });
assert.equal(summary(days, D(12, 8), 1).focus, 10 * M);
assert.equal(summary(days, D(12, 8), 7).focus, 40 * M);
assert.equal(dayOf(log(days, D(12, 8), { tasks: -3 }), D(12, 8)).tasks, 0);
assert.equal(trend(days, D(12, 8), 1).length, 7);
for (const n of [30, 90, 365]) assert.equal(trend(days, D(12, 8), n).reduce((s, p) => s + p.focus, 0), 40 * M);
assert.deepEqual([45000, 25 * M, 60 * M, 65 * M].map(duration), ['45 s', '25 min', '1 h', '1 h 05']);
// temps réellement passé, y compris après une pause
let t = start(ready('focus', 0, { focus: 25 }), 0);
assert.equal(elapsed(t, 5 * M), 5 * M);
t = pause(t, 5 * M);
assert.equal(elapsed(t, 9 * M), 0);
assert.equal(elapsed(start(t, 9 * M), 1e9), 20 * M);
console.log('statistiques ok');
