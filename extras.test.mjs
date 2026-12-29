import assert from 'node:assert/strict';
import { embed } from './links.js';
import { readTimer, readCode, newCode, connect } from './rooms.js';
import { week, doneThisWeek } from './habits.js';
const src = u => embed(u)?.src;
assert.equal(src('https://open.spotify.com/intl-fr/playlist/37i9dQ?si=x'), 'https://open.spotify.com/embed/playlist/37i9dQ');
assert.equal(src(' https://www.youtube.com/watch?v=jfKfPfyJRdk&t=3 '), 'https://www.youtube-nocookie.com/embed/jfKfPfyJRdk');
assert.equal(src('https://youtu.be/jfKfPfyJRdk?si=a'), 'https://www.youtube-nocookie.com/embed/jfKfPfyJRdk');
assert.equal(src('https://www.youtube.com/live/abc-_1'), 'https://www.youtube-nocookie.com/embed/abc-_1');
assert.equal(src('https://music.youtube.com/playlist?list=PL1'), 'https://www.youtube-nocookie.com/embed/videoseries?list=PL1');
assert.equal(src('https://music.apple.com/fr/album/x/1?i=2'), 'https://embed.music.apple.com/fr/album/x/1?i=2');
assert.equal(src('https://www.deezer.com/fr/playlist/12'), 'https://widget.deezer.com/widget/dark/playlist/12');
for (const bad of ['', 'x', 'javascript:alert(1)', 'https://evil.com/watch?v=a', 'http://youtu.be/a', 'https://youtu.be/', 'https://open.spotify.com.evil.com/playlist/a', 'https://youtube.com/watch?v="><script>'])
  assert.equal(embed(bad), null, bad);
const code = newCode();
assert.equal(readCode(code), code);
assert.equal(readCode(`https://x.github.io/cocon/#salon=${code}`), code);
assert.equal(readCode('trop court'), null);
assert.deepEqual(readTimer({ phase: 'focus', done: 1, left: 5, running: true, from: 'x' }), { phase: 'focus', done: 1, left: 5, running: true });
assert.equal(readTimer({ phase: 'focus', done: 0, left: 5, up: true }).up, true); // chronomètre de l'hôte
for (const bad of [null, {}, { phase: 'x', done: 0, left: 1 }, { phase: 'focus', done: 9, left: 1 }, { phase: 'focus', done: 0, left: 1e12 }, { phase: 'focus', done: 0, left: '1' }])
  assert.equal(readTimer(bad), null);
const sunday = new Date(2026, 11, 27, 15);
assert.equal(week(sunday)[0].getDate(), 21);
assert.equal(doneThisWeek({ days: { '2026-12-20': true, '2026-12-21': true, '2026-12-27': true, '2026-12-28': true } }, sunday), 2);
// Une connexion morte (aucune réponse) se rouvre au deuxième battement.
const real = { setInterval, setTimeout };
let opened = 0, beat, status = [];
globalThis.setInterval = f => { beat = f; };
globalThis.setTimeout = f => { f(); };
globalThis.WebSocket = class { constructor() { opened++; this.readyState = 1; last = this; } send() {} close() {} };
let last;
const link = connect(code, {}, { status: up => status.push(up), people() {} });
last.onopen(); beat(); last.onmessage({ data: '["1","1","phoenix","phx_reply",{}]' }); beat();
assert.equal(opened, 1); beat();
assert.equal(opened, 2); assert.deepEqual(status, [false]);
link.leave(); Object.assign(globalThis, real);
console.log('liens, salons, habitudes ok');
