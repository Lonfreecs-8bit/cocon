// Logique pure du minuteur : tout repose sur une heure de fin, car iOS suspend les minuteries en arrière-plan.
export const PHASES = ['focus', 'short', 'long'];
export const ready = (phase, done, cfg) => ({ phase, done, endAt: null, left: cfg[phase] * 60000 });
export const remaining = (t, now) => Math.max(0, t.endAt === null ? t.left : t.endAt - now);
// Temps écoulé depuis le dernier démarrage (left ne bouge pas pendant que le minuteur tourne).
export const elapsed = (t, now) => t.endAt === null ? 0 : t.left - remaining(t, now);
export const start = (t, now) => ({ ...t, endAt: now + t.left });
export const pause = (t, now) => ({ ...t, left: remaining(t, now), endAt: null });
export function finish(t, cfg) {
  if (t.phase !== 'focus') return ready('focus', t.phase === 'long' ? 0 : t.done, cfg);
  const done = t.done + 1;
  return ready(done >= 4 ? 'long' : 'short', done, cfg);
}
export const format = ms => {
  const s = Math.ceil(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};
export const minutes = (value, fallback) => {
  const n = Math.round(Number(value));
  return n >= 1 && n <= 180 ? n : fallback;
};
