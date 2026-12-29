import assert from 'node:assert/strict';
import { mergeState, merge, same } from './merge.js';
const day = (focus, timers = 1) => ({ focus, break: 0, timers, tasks: 0, started: true });
const empty = { name: '', tasks: [], days: {}, note: '', sounds: {}, habits: [], goals: [], music: { url: '', kept: [] }, themes: { home: 'a', focus: 'a' }, cfg: { focus: 25 }, share: false, prefs: {}, quotes: [] };
const task = (id, text, done = false) => ({ id, text, done });
const old = { ...empty, name: 'Hugo', tasks: [task(1, 'lire'), task(2, 'écrire')], days: { d1: day(100) }, note: 'a', cfg: { focus: 50 } };

assert(same({ a: 1, b: [{ c: 2 }] }, { b: [{ c: 2 }], a: 1 }));
assert(!same({ a: 1 }, { b: 1 }));
// Nouvel appareil vide : il reçoit tout, sans imposer ses réglages d'origine.
assert.deepEqual(mergeState(empty, empty, old), old);
// Première connexion avec des données des deux côtés : rien ne se perd.
const ipad = { ...empty, days: { d1: day(30), d2: day(5) }, tasks: [task(3, 'courir')], note: 'b' };
const both = mergeState(empty, ipad, old);
assert.equal(both.days.d1.focus, 130); assert.equal(both.days.d2.focus, 5);
assert.deepEqual(both.tasks.map(t => t.id), [1, 2, 3]);
assert.equal(both.note, 'a\n\nb'); assert.equal(both.name, 'Hugo'); assert.equal(both.cfg.focus, 50);
// Resynchroniser sans changement ne compte rien en double.
assert.deepEqual(mergeState(both, both, both), both);
// Deux appareils modifient la même version.
const pc = { ...old, tasks: [task(1, 'lire', true)], days: { d1: day(160, 2) }, themes: { home: 'b', focus: 'a' } };
const pad = { ...old, tasks: [task(1, 'lire'), task(2, 'écrire'), task(4, 'neuf')], days: { d1: day(110, 2) }, themes: { home: 'a', focus: 'c' }, note: 'a2' };
const m = mergeState(old, pc, pad);
assert.deepEqual(m.tasks, [task(1, 'lire', true), task(4, 'neuf')]);
assert.equal(m.days.d1.focus, 170); assert.equal(m.days.d1.timers, 3);
assert.deepEqual(m.themes, { home: 'b', focus: 'c' }); assert.equal(m.note, 'a2');
// Supprimé d'un côté, modifié de l'autre : on garde.
assert.deepEqual(merge([task(1, 'x')], [], [task(1, 'x', true)]), [task(1, 'x', true)]);
// Une habitude décochée le reste.
assert.deepEqual(merge([{ id: 1, days: { a: true, b: true } }], [{ id: 1, days: { a: true } }], [{ id: 1, days: { a: true, b: true, c: true } }]), [{ id: 1, days: { a: true, c: true } }]);
// Une donnée ajoutée par une version plus récente de l'app est préservée.
assert.equal(mergeState(empty, empty, { ...old, futur: 1 }).futur, 1);
console.log('fusion ok');
