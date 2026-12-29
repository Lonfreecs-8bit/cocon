// Logique pure du minuteur : tout repose sur une heure de fin, car iOS suspend les minuteries en arrière-plan.
export const PHASES = ['focus', 'short', 'long'];
export const CHRONOS = { pomodoro: 'Pomodoro', countdown: 'Compte à rebours', stopwatch: 'Chronomètre', animedoro: 'Animedoro', deep: '52/17' };
// Durées en minutes du mode choisi. Une pause absente n'existe pas dans ce mode.
// shortcut: le chronomètre s'arrête à 3 h, limite des salons et du groupe ; les relever ensemble si besoin.
export function lengths(prefs, cfg, task) {
  if (prefs.chrono === 'stopwatch') return { focus: 180, up: true };
  const base = prefs.chrono === 'countdown' ? { focus: prefs.countdown }
    : prefs.chrono === 'animedoro' ? { focus: prefs.anime, short: prefs.episode }
    : prefs.chrono === 'deep' ? { focus: 52, short: 17 } : { ...cfg };
  if (!prefs.eta) return base;
  const focus = task?.eta || base.focus;
  return prefs.taskBreaks ? { focus, short: prefs.taskBreak } : { ...base, focus };
}
export function ready(phase, done, cfg) {
  if (!cfg[phase]) phase = 'focus'; // cette pause n'existe pas dans le mode choisi
  return { phase, done, endAt: null, left: cfg[phase] * 60000, ...cfg.up && { up: true } };
}
export const remaining = (t, now) => Math.max(0, t.endAt === null ? t.left : t.endAt - now);
// Temps écoulé depuis le dernier démarrage (left ne bouge pas pendant que le minuteur tourne).
export const elapsed = (t, now) => t.endAt === null ? 0 : t.left - remaining(t, now);
export const start = (t, now) => ({ ...t, endAt: now + t.left });
export const pause = (t, now) => ({ ...t, left: remaining(t, now), endAt: null });
export function finish(t, cfg) {
  if (t.phase !== 'focus') return ready('focus', t.phase === 'long' ? 0 : t.done, cfg);
  const done = t.done % 4 + 1;
  return ready(!cfg.short ? 'focus' : cfg.long && done >= 4 ? 'long' : 'short', done, cfg);
}
const clock = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
export const format = ms => clock(Math.ceil(ms / 1000));
export const shown = (t, now) => t.up ? clock(Math.floor((180 * 60000 - remaining(t, now)) / 1000)) : format(remaining(t, now));
// Part écoulée, de 0 à 1. Le chronomètre fait un tour par heure.
export function progress(t, now, cfg) {
  const left = remaining(t, now);
  if (t.up) return (180 * 60000 - left) % 36e5 / 36e5;
  return 1 - left / Math.max(t.left, (cfg[t.phase] ?? 0) * 60000, 1);
}
// Heure de fin des tâches restantes d'après leurs durées estimées ; null si aucune n'en a.
export function doneBy(tasks, now, pauseMin = 0, spent = 0) {
  const rest = tasks.filter(t => !t.done && t.eta);
  return rest.length ? now + Math.max(0, rest.reduce((s, t) => s + t.eta, 0) * 60000 - spent) + (rest.length - 1) * pauseMin * 60000 : null;
}
export const minutes = (value, fallback) => {
  const n = Math.round(Number(value));
  return n >= 1 && n <= 180 ? n : fallback;
};
