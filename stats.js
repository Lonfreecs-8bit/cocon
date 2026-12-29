// Logique pure des statistiques. days = { 'AAAA-MM-JJ': { focus, break, timers, tasks, started } }, durées en ms, dates locales.
const pad = n => String(n).padStart(2, '0');
export const key = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const parse = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const EMPTY = { focus: 0, break: 0, timers: 0, tasks: 0, started: false };
export const dayOf = (days, date) => ({ ...EMPTY, ...days[key(date)] });

export function log(days, date, change) {
  const day = dayOf(days, date);
  for (const [k, v] of Object.entries(change)) day[k] = k === 'started' ? v : Math.max(0, day[k] + v);
  return { ...days, [key(date)]: day };
}

// Un jour compte dès qu'un focus est lancé ; un week-end sans session ne casse pas la série. Série au soir de chaque jour, en une passe.
function runs(days, today) {
  const first = Object.keys(days).filter(k => days[k].started).sort()[0], out = {};
  let current = 0;
  if (first) for (let d = parse(first); d <= today; d = addDays(d, 1)) {
    const { started } = dayOf(days, d);
    if (started) current++;
    out[key(d)] = current; // un jour pas encore commencé garde la série de la veille
    if (!started && d.getDay() % 6 !== 0) current = 0;
  }
  return out;
}
export function streaks(days, today) {
  const all = Object.values(runs(days, today));
  return { current: all.at(-1) ?? 0, longest: all.reduce((a, b) => Math.max(a, b), 0) };
}

// Flocus ne publie pas sa formule exacte : ingrédients et bonus de série viennent de son aide, les poids sont les nôtres.
// 60 pts de focus (plein à 100 min) + 20 pts de tâches (5 chacune) + 20 pts si les pauses font 10 à 35 % du focus.
export function score(day, streak) {
  const minutes = day.focus / 60000, ratio = day.break / day.focus;
  const base = Math.min(60, minutes * 0.6) + Math.min(20, day.tasks * 5)
    + (minutes >= 25 && ratio >= 0.1 && ratio <= 0.35 ? 20 : 0);
  const bonus = streak >= 180 ? 1.2 : streak >= 90 ? 1.15 : streak >= 30 ? 1.1 : streak >= 7 ? 1.05 : 1;
  return Math.min(100, Math.round(base * bonus));
}

export function summary(days, end, length) {
  const total = { ...EMPTY }, series = runs(days, end);
  let scores = 0, active = 0;
  for (let i = 0; i < length; i++) {
    const date = addDays(end, -i), day = dayOf(days, date);
    for (const k of ['focus', 'break', 'timers', 'tasks']) total[k] += day[k];
    if (day.focus || day.tasks) { active++; scores += score(day, series[key(date)] ?? 0); }
  }
  return { ...total, score: active ? Math.round(scores / active) : 0 };
}

export function span(days, today) { // nombre de jours depuis la première donnée
  const first = Object.keys(days).sort()[0];
  return first ? Math.max(1, Math.round((addDays(today, 0) - parse(first)) / 864e5) + 1) : 1;
}

export function trend(days, today, length) {
  const size = length <= 31 ? 1 : length <= 180 ? 7 : 30;
  const count = Math.max(7, Math.ceil(length / size));
  return Array.from({ length: count }, (_, i) => {
    const end = addDays(today, -(count - 1 - i) * size);
    let focus = 0;
    for (let j = 0; j < size; j++) focus += dayOf(days, addDays(end, -j)).focus;
    return { from: addDays(end, 1 - size), to: end, focus };
  });
}

export function duration(ms) {
  const m = Math.floor(ms / 60000);
  if (m < 1) return `${Math.floor(ms / 1000)} s`;
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${pad(m % 60)}` : ''}`;
}
export const plural = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`;
