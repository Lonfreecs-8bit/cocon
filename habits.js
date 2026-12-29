import { key, addDays } from './stats.js';

export const week = today => { // du lundi au dimanche
  const monday = addDays(today, -((today.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
};
export const doneThisWeek = (habit, today) => week(today).filter(d => habit.days[key(d)]).length;

const IDEAS = {
  Apprendre: [['📖', 'Lire'], ['🧠', 'Étudier'], ['🗂️', 'Revoir mes notes'], ['💻', 'Coder'], ['🗣️', 'Pratiquer une langue']],
  Santé: [['🏃', 'Courir'], ['🚶', 'Marcher'], ['💪', 'Faire du sport'], ['💧', 'Boire assez d’eau'], ['🥗', 'Bien manger']],
  'Bien-être': [['🌙', 'Me coucher tôt'], ['🧘', 'Méditer'], ['📵', 'Une heure sans écran'], ['✍️', 'Écrire mon journal']],
  Créer: [['🎨', 'Dessiner'], ['🎸', 'Jouer de la musique'], ['📝', 'Écrire']],
  'Vie perso': [['📞', 'Appeler un proche'], ['🧹', 'Ranger un peu'], ['💸', 'Noter mes dépenses']],
};
const GOALS = {
  Apprendre: [['🎓', 'Réussir mon examen'], ['🗣️', 'Apprendre une langue'], ['📚', 'Lire 12 livres cette année'], ['💻', 'Apprendre à coder']],
  Santé: [['🏃', 'Courir 5 km'], ['💪', 'Gagner en force'], ['🌙', 'Mieux dormir'], ['🥗', 'Manger plus sain']],
  Projets: [['🚀', 'Lancer un projet'], ['💼', 'Trouver un travail'], ['✍️', 'Finir un premier jet'], ['💸', 'Économiser']],
  Équilibre: [['🧘', 'Moins stresser'], ['📱', 'Réduire les écrans'], ['💛', 'Voir plus mes proches'], ['🏡', 'Garder un chez-moi rangé']],
};
const EMOJIS = ['🎯', '📖', '🧠', '🎓', '📚', '✍️', '💻', '🏃', '💪', '🧘', '🌙', '💧', '🎨', '🎸', '💛', '🚀', '✨'];

const $ = id => document.getElementById(id);
export const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

export function setupHabits(state, save) {
  const goalOf = habit => state.goals.find(g => g.id === habit.goal);

  function check(habit, day = key(new Date())) {
    if (habit.days[day]) delete habit.days[day]; else habit.days[day] = true;
    save(); render();
  }
  function button(habit) {
    const on = !!habit.days[key(new Date())];
    const b = el('button', { className: 'tick', onclick: () => check(habit) });
    b.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
    b.setAttribute('aria-pressed', on);
    b.setAttribute('aria-label', `${habit.name}, fait aujourd’hui`);
    return b;
  }

  function render() {
    const today = new Date(), names = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
    $('habitList').replaceChildren(...state.habits.map(habit => {
      const done = doneThisWeek(habit, today), goal = goalOf(habit);
      const dots = el('div', { className: 'week' }, ...week(today).map((d, i) => { // un jour oublié se coche après coup
        const day = el('button', { textContent: names[i], disabled: d > today, className: `${habit.days[key(d)] ? 'on' : ''} ${key(d) === key(today) ? 'today' : ''}`, onclick: () => check(habit, key(d)) });
        day.setAttribute('aria-pressed', !!habit.days[key(d)]);
        day.setAttribute('aria-label', d.toLocaleDateString('fr-FR', { weekday: 'long' }));
        return day;
      }));
      const edit = el('button', { className: 'remove', innerHTML: '<svg aria-hidden="true"><use href="#i-pencil"/></svg>', onclick: () => open('', habit) });
      edit.setAttribute('aria-label', `Modifier ${habit.name}`);
      return el('li', { className: done >= habit.target ? 'met' : '' }, button(habit),
        el('div', { className: 'what' }, el('strong', { textContent: `${habit.emoji} ${habit.name}` }),
          el('small', { textContent: `${done} sur ${habit.target} cette semaine${goal ? ` · ${goal.name}` : ''}` }), dots), edit);
    }));
    $('habitEmpty').hidden = state.habits.length > 0;
    $('homeHabits').replaceChildren(...state.habits.map(habit => {
      const b = el('button', { textContent: `${habit.emoji} ${habit.name}`, onclick: () => check(habit) });
      b.setAttribute('aria-pressed', !!habit.days[key(today)]);
      return b;
    }));
    renderGoals(today);
  }

  function renderGoals(today) {
    $('goalList').replaceChildren(...state.goals.map(goal => {
      const linked = state.habits.filter(h => h.goal === goal.id);
      const target = linked.reduce((s, h) => s + h.target, 0);
      const done = linked.reduce((s, h) => s + Math.min(h.target, doneThisWeek(h, today)), 0);
      const days = goal.date ? Math.round((new Date(`${goal.date}T00:00`) - addDays(today, 0)) / 864e5) : null;
      const when = days === null ? '' : days > 1 ? `Dans ${days} jours` : days === 1 ? 'Demain' : days === 0 ? 'Aujourd’hui' : 'Date passée';
      const bar = el('div', { className: 'bar' }, el('i'));
      bar.firstChild.style.transform = `scaleX(${target ? done / target : 0})`;
      return el('div', { className: `group goal ${goal.done ? 'reached' : ''}` },
        el('header', {}, el('strong', { textContent: `${goal.emoji} ${goal.name}` }), el('small', { textContent: goal.done ? 'Atteint' : when })),
        el('p', { textContent: linked.length ? `${linked.map(h => h.name).join(', ')} : ${done} sur ${target} cette semaine` : 'Aucune habitude reliée pour le moment.' }),
        bar,
        el('footer', {},
          el('button', { className: 'soft', textContent: 'Modifier', onclick: () => editGoal(goal) }),
          el('button', { className: 'soft', textContent: 'Ajouter une habitude', onclick: () => open(goal.id) }),
          el('button', { className: 'soft', textContent: goal.done ? 'Reprendre' : 'Objectif atteint', onclick: () => { goal.done = !goal.done; save(); render(); } })));
    }));
    $('goalEmpty').hidden = state.goals.length > 0;
  }

  // Choix d'icône commun aux objectifs et aux habitudes.
  function emojis(box, current, pick) {
    const choices = [...new Set([current, ...EMOJIS])];
    box.replaceChildren(...choices.map(e => {
      const b = el('button', { type: 'button', textContent: e, onclick: () => { pick(e); emojis(box, e, pick); } });
      b.setAttribute('aria-pressed', e === current);
      return b;
    }));
  }

  // On retrouve l'élément par son identifiant : une synchro a pu remplacer l'objet pendant que la fenêtre était ouverte.
  let editing = null, goalIcon;
  function editGoal(goal) {
    editing = goal.id;
    goalIcon = goal.emoji;
    emojis($('goalEmojis'), goal.emoji, e => { goalIcon = e; });
    $('editGoalName').value = goal.name;
    $('editGoalDate').value = goal.date;
    $('editGoalDone').checked = goal.done;
    $('linked').hidden = !state.habits.length;
    $('linked').replaceChildren($('linked').firstElementChild, ...state.habits.map(h => {
      const box = el('input', { type: 'checkbox', checked: h.goal === goal.id, value: h.id });
      return el('label', {}, box, `${h.emoji} ${h.name}`);
    }));
    $('goalDialog').showModal();
  }
  $('noDate').onclick = () => { $('editGoalDate').value = ''; };
  $('goalEdit').onsubmit = e => {
    e.preventDefault();
    const goal = state.goals.find(g => g.id === editing), name = $('editGoalName').value.trim();
    if (!name) return $('editGoalName').focus();
    if (goal) {
      Object.assign(goal, { name, emoji: goalIcon, date: $('editGoalDate').value, done: $('editGoalDone').checked });
      $('linked').querySelectorAll('input').forEach(box => {
        const habit = state.habits.find(h => h.id === box.value);
        if (habit && box.checked) habit.goal = goal.id; else if (habit?.goal === goal.id) habit.goal = '';
      });
      save(); render();
    }
    $('goalDialog').close();
  };
  $('deleteGoal').onclick = () => {
    if (!confirm('Supprimer cet objectif ? Ses habitudes restent.')) return;
    state.goals = state.goals.filter(g => g.id !== editing);
    state.habits.forEach(h => { if (h.goal === editing) h.goal = ''; });
    save(); render();
    $('goalDialog').close();
  };

  let emoji = '✨', target = 5;
  const setEmoji = e => { emoji = e; emojis($('habitEmojis'), e, setEmoji); };
  const chips = (list, pick) => list.map(([e, name]) => el('button', { type: 'button', className: 'chip', textContent: `${e} ${name}`, onclick: () => pick(e, name) }));
  function category(name) {
    $('categories').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.textContent === name));
    $('ideas').replaceChildren(...chips(IDEAS[name], (e, n) => { setEmoji(e); $('habitName').value = n; }));
  }
  function setTarget(n) {
    target = n;
    $('targets').querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-pressed', i + 1 === n));
  }
  function open(goal = '', habit = null) {
    editing = habit?.id ?? null;
    if (habit) goal = habit.goal;
    setEmoji(habit?.emoji ?? '✨');
    $('habitTitle').textContent = habit ? 'Modifier l’habitude' : 'Qu’est-ce que tu veux garder comme rythme ?';
    $('saveHabit').textContent = habit ? 'Enregistrer' : 'Ajouter l’habitude';
    $('categories').hidden = $('ideas').hidden = !!habit;
    $('deleteHabit').hidden = !habit;
    $('habitName').value = habit?.name ?? '';
    $('habitGoal').replaceChildren(new Option('Aucun', ''), ...state.goals.filter(g => !g.done || g.id === goal).map(g => new Option(g.name, g.id)));
    $('habitGoal').value = goal;
    category(Object.keys(IDEAS)[0]);
    setTarget(habit?.target ?? 5);
    $('habitDialog').showModal();
  }

  $('categories').append(...Object.keys(IDEAS).map(name => el('button', { type: 'button', textContent: name, onclick: () => category(name) })));
  $('targets').append(...[1, 2, 3, 4, 5, 6, 7].map(n => el('button', { type: 'button', textContent: n, onclick: () => setTarget(n) })));
  $('habitForm').onsubmit = e => {
    e.preventDefault();
    const name = $('habitName').value.trim();
    if (!name) return $('habitName').focus();
    const values = { name, emoji, target, goal: $('habitGoal').value };
    if (!editing) state.habits.push({ id: crypto.randomUUID(), ...values, days: {} });
    else Object.assign(state.habits.find(h => h.id === editing) ?? {}, values);
    save(); render();
    $('habitDialog').close();
  };
  $('deleteHabit').onclick = () => {
    if (!confirm('Supprimer cette habitude et son historique ?')) return;
    state.habits = state.habits.filter(h => h.id !== editing);
    save(); render();
    $('habitDialog').close();
  };
  document.querySelectorAll('.modal').forEach(modal => {
    modal.querySelector('[data-close]').onclick = () => modal.close();
    modal.onclick = e => { if (e.target === modal) modal.close(); };
  });
  document.querySelectorAll('[data-add-habit]').forEach(b => { b.onclick = () => open(); });

  let goalEmoji = '🎯';
  $('goalIdeas').append(...Object.entries(GOALS).flatMap(([name, list]) => [el('h3', { textContent: name }),
    el('div', { className: 'chips' }, ...chips(list, (e, n) => { goalEmoji = e; $('goalName').value = n; $('goalName').focus(); }))]));
  $('goalForm').onsubmit = e => {
    e.preventDefault();
    const name = $('goalName').value.trim();
    if (!name) return $('goalName').focus();
    state.goals.push({ id: crypto.randomUUID(), name, emoji: goalEmoji, date: $('goalDate').value, done: false });
    $('goalForm').reset();
    goalEmoji = '🎯';
    save(); render();
    $('goalList').lastElementChild.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
  render();
  return render;
}
