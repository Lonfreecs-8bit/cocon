import assert from 'node:assert/strict';
import { ready, start, pause, remaining, finish, format, minutes } from './timer.js';
const cfg = { focus: 25, short: 5, long: 15 };
let t = start(ready('focus', 0, cfg), 1000);
assert.equal(remaining(t, 61000), 24 * 60000);
assert.equal(remaining(t, 9e9), 0);
t = pause(t, 61000);
assert.equal(remaining(t, 9e9), 24 * 60000);
assert.equal(remaining(start(t, 9e9), 9e9), 24 * 60000);
const seen = [];
t = ready('focus', 0, cfg);
for (let i = 0; i < 9; i++) { seen.push(t.phase); t = finish(t, cfg); }
assert.deepEqual(seen, ['focus', 'short', 'focus', 'short', 'focus', 'short', 'focus', 'long', 'focus']);
assert.equal(format(25 * 60000), '25:00');
assert.equal(format(1), '00:01');
assert.equal(format(180 * 60000), '180:00');
assert.deepEqual(['', '0', '181', 'x', '50'].map(v => minutes(v, 25)), [25, 25, 25, 25, 50]);
console.log('minuteur ok');
