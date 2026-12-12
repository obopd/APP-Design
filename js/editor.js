// Bottom sheet for creating / editing a to-do or a schedule item.
import { h, icon, ICONS, todayKey, toMinutes, fromMinutes, pad, daysBetween, dateKey, addDays, parseKey, fmt } from './util.js';
import { cur, save, uid, REPEATS, TRACKS, categoryTree, rollsOver, todoDate, tiedTo, setTie, isRoutine, todosOn } from './store.js';
import { openFolderSheet } from './folders.js';
import { ask, selectButton, pickMany } from './ui.js';
import { postponeTomorrow, postponePick } from './postpone.js';
import { shareField } from './people.js';
import { tr, trn } from './i18n.js';

const dialog = document.getElementById('editor');

const ALERTS = [
  ['none', tr('None')],
  ['0', tr('On time')],
  ['10', tr('10 min')],
  ['30', tr('30 min')],
  ['60', tr('1 hour')],
  ['1440', tr('1 day')],
];

function segmented(options, value, onPick) {
  const el = h('div', { class: 'segmented', role: 'radiogroup' });
  const paint = (v) => el.querySelectorAll('button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.v === v)));
  for (const [v, label] of options) {
    el.append(h('button', { type: 'button', role: 'radio', 'data-v': v, onclick: () => { paint(v); onPick(v); } }, label));
  }
  paint(value);
  return el;
}

const field = (label, control) => h('label', { class: 'field' }, h('span', {}, label), control);
const select = (options, value) => selectButton(options, value);

/**
 * openEditor({ kind: 'todo'|'event', item?, date?, hour?, repeat? })
 * With `item` it edits in place; otherwise it creates a new one.
 */
export function openEditor({ kind, item = null, date = todayKey(), hour = null, repeat: presetRepeat = 'none', category: presetCategory = null, occurrence = null }) {
  const isNew = !item;
  let type = kind;
  const startHour = hour ?? Math.min(new Date().getHours() + 1, 23);
  // A due to-do that has rolled forward shows the day it's on now.
  const draft = item ? { ...item, date: kind === 'todo' && rollsOver(item) ? todoDate(item) : item.date } : {
    title: '', date, important: false, notes: '',
    allDay: false, start: `${pad(startHour)}:00`, end: fromMinutes(Math.min(startHour * 60 + 60, 23 * 60 + 59)),
    repeat: presetRepeat, until: '', alert: 'none', category: presetCategory,
  };

  const title = h('input', { type: 'text', placeholder: tr('Title'), maxlength: '80', value: draft.title, autocomplete: 'off', enterkeyhint: 'done', 'aria-label': tr('Title') });
  let important = !!draft.important;
  const star = h('button', {
    type: 'button', class: 'icon-btn star-btn', 'aria-label': tr('Important'), 'aria-pressed': String(important),
    onclick: () => { important = !important; star.setAttribute('aria-pressed', String(important)); star.textContent = important ? '★' : '☆'; },
  }, important ? '★' : '☆');

  const notes = h('textarea', { class: 'notes', placeholder: tr('Notes'), rows: '2', 'aria-label': tr('Notes') });
  notes.value = draft.notes || '';
  const dateIn = h('input', { type: 'date', value: draft.date, required: true });
  // Events can run over several days: the last day (the same day = a one-day event).
  const endIn = h('input', { type: 'date', value: draft.endDate || draft.date, 'aria-label': tr('Ends') });
  const allDay = h('input', { type: 'checkbox', class: 'switch', checked: draft.allDay });
  const start = h('input', { type: 'time', value: draft.start || '09:00', 'aria-label': tr('Start') });
  const end = h('input', { type: 'time', value: draft.end || '10:00', 'aria-label': tr('End') });
  const repeat = select(REPEATS, draft.repeat || 'none');
  const until = h('input', { type: 'date', value: draft.until || '', 'aria-label': tr('Until') });
  // "Days of week": tap the weekdays it repeats on (default: the date's weekday).
  let days = draft.days?.length ? [...draft.days] : [parseKey(draft.date).getDay()];
  let daysTouched = !!draft.days?.length; // until a day is tapped, it follows the Date field
  const daysRow = h('div', { class: 'segmented repeat-days', role: 'group', 'aria-label': tr('Days of week') },
    ...Array.from({ length: 7 }, (_, i) => h('button', { type: 'button', role: 'checkbox', onclick: () => {
      days = days.includes(i) ? days.filter((x) => x !== i) : [...days, i].sort();
      daysTouched = true;
      paintDays();
    } }, fmt({ weekday: 'short' }).format(new Date(2023, 0, 1 + i)))));
  const paintDays = () => [...daysRow.children].forEach((b, i) => b.setAttribute('aria-checked', String(days.includes(i))));
  paintDays();
  const due = h('input', { type: 'date', value: draft.due || '', 'aria-label': tr('Due date') });
  const alert = select(ALERTS, draft.alert || 'none');
  const track = select(TRACKS, draft.track || 'none');

  // Folder picker; "New…" opens the folder sheet (name + underline color).
  const category = selectButton([], '');
  const fillCategories = (selected) => {
    category.setOptions([
      ['', tr('None')],
      ...categoryTree().map(({ cat, depth }) => [cat.id, `${'\u2002'.repeat(depth * 2)}${cat.name}`]),
      ['__new', tr('New…')],
    ], selected || '');
  };
  fillCategories(draft.category);
  let lastCategory = category.value;
  category.addEventListener('change', () => {
    if (category.value !== '__new') { lastCategory = category.value; return; }
    openFolderSheet({
      onDone: (id) => { lastCategory = id; fillCategories(id); },
      onCancel: () => fillCategories(lastCategory),
    });
  });

  const share = shareField(draft.sharedWith || []);
  const timeRow = field(tr('Time'), h('span', { class: 'times' }, start, '–', end));
  const untilRow = field(tr('Until'), until);
  const dueRow = field(tr('Due'), due);
  // Tie: alternatives — doing any one of the tied to-dos covers the others that day.
  let tiePick = item ? tiedTo(item) : [];
  const tieLabel = () => (tiePick.length ? tiePick.map((x) => x.title).join(', ') : tr('None'));
  const tieBtn = h('button', { type: 'button', class: 'select-btn tie-btn', 'aria-label': tr('Tie with other to-dos') }, tieLabel());
  tieBtn.addEventListener('click', async (e) => {
    e.preventDefault();
    const routine = repeat.value !== 'none';
    const pool = cur().todos.filter((x) => x !== item && isRoutine(x) === routine
      && (routine ? todosOn(dateIn.value || draft.date).includes(x) : !x.done));
    const names = Object.fromEntries(cur().categories.map((c) => [c.id, c.name]));
    const chosen = await pickMany(pool.map((x) => [x.id, x.title, names[x.category] || '']), tiePick.map((x) => x.id), {
      title: tr('Do one of these'), message: tr('Doing any one of them counts for all.'), empty: routine ? tr('No other routines yet.') : tr('No other to-dos yet.'),
    });
    if (!chosen) return;
    tiePick = pool.filter((x) => chosen.includes(x.id));
    tieBtn.textContent = tieLabel();
  });
  const todoRows = [field(tr('Folder'), category), field(tr('Track'), track), h('div', { class: 'field' }, h('span', {}, tr('Or')), tieBtn)];
  const dateLabel = h('span', {}, tr('Date'));
  const dateRow = h('label', { class: 'field' }, dateLabel, dateIn);
  const endRow = field(tr('Ends'), endIn);
  const eventRows = [endRow, field(tr('All-day'), allDay), timeRow, field(tr('Alert'), alert)];

  const sync = () => {
    todoRows.forEach((r) => { r.hidden = type !== 'todo'; });
    eventRows.forEach((r) => { r.hidden = type !== 'event'; });
    if (type === 'event') timeRow.hidden = allDay.checked;
    dateLabel.textContent = type === 'event' ? tr('Starts') : tr('Date');
    untilRow.hidden = repeat.value === 'none';
    daysRow.hidden = repeat.value !== 'days';
    dueRow.hidden = type !== 'todo' || repeat.value !== 'none'; // routines repeat on their own
  };
  allDay.addEventListener('change', sync);
  repeat.addEventListener('change', sync);

  // Moving the first day moves the last day with it (same length); the end never comes first.
  let lastStart = dateIn.value;
  dateIn.addEventListener('change', () => {
    if (!daysTouched && dateIn.value) { days = [parseKey(dateIn.value).getDay()]; paintDays(); }
    if (lastStart && endIn.value && dateIn.value) {
      const len = Math.max(0, daysBetween(lastStart, endIn.value));
      endIn.value = dateKey(addDays(parseKey(dateIn.value), len));
    }
    lastStart = dateIn.value;
  });
  endIn.addEventListener('change', () => { if (endIn.value && dateIn.value && endIn.value < dateIn.value) endIn.value = dateIn.value; });

  // Keep the end after the start when the start moves (on a one-day event).
  start.addEventListener('change', () => {
    if (endIn.value > dateIn.value) return;
    if (end.value && toMinutes(end.value) <= toMinutes(start.value)) {
      end.value = fromMinutes(Math.min(toMinutes(start.value) + 60, 23 * 60 + 59));
    }
  });

  const close = () => dialog.close();

  const submit = (ev) => {
    ev.preventDefault();
    const text = title.value.trim();
    if (!text) { title.focus(); return; }
    const date = dateIn.value || draft.date;
    const base = {
      title: text, date, important, notes: notes.value.trim(),
      repeat: repeat.value, until: repeat.value !== 'none' && until.value >= date ? until.value : '',
    };
    if (repeat.value === 'days') base.days = days.length ? days : [parseKey(date).getDay()];
    if (share) base.sharedWith = share.value();

    if (type === 'todo') {
      // Due date: one-off only, never before the to-do's date.
      const dueKey = repeat.value === 'none' && due.value ? (due.value < date ? date : due.value) : '';
      const data = { ...base, category: category.value && category.value !== '__new' ? category.value : null, track: track.value, due: dueKey };
      const todo = isNew ? { id: uid(), ...data } : Object.assign(item, data);
      if (isNew) cur().todos.push(todo);
      setTie(todo, tiePick.filter((x) => cur().todos.includes(x)));
    } else {
      const s = start.value || '09:00';
      const endDate = endIn.value && endIn.value > date ? endIn.value : '';
      let e = end.value || fromMinutes(toMinutes(s) + 60);
      if (!endDate && toMinutes(e) <= toMinutes(s)) e = fromMinutes(Math.min(toMinutes(s) + 60, 23 * 60 + 59));
      const data = { ...base, allDay: allDay.checked, start: s, end: e, alert: alert.value, endDate };
      if (isNew) cur().events.push({ id: uid(), ...data });
      else Object.assign(item, data);
    }
    save();
    close();
  };

  const remove = async () => {
    const routine = item.repeat && item.repeat !== 'none';
    if (!await ask({
      title: tr('Delete “{0}”?', item.title),
      message: routine ? tr('This removes the routine from every day it repeats.') : '',
      ok: tr('Delete'), danger: true,
    })) return;
    const list = kind === 'todo' ? 'todos' : 'events';
    cur()[list] = cur()[list].filter((x) => x !== item);
    save();
    close();
  };

  // Existing to-dos: move this day's to-do to tomorrow or another date (a div, not a
  // <label>, so tapping the word doesn't trigger the first button).
  const fromKey = occurrence || draft.date;
  const postponeRow = !isNew && kind === 'todo' ? h('div', { class: 'field postpone-row' },
    h('span', {}, tr('Postpone')),
    h('span', { class: 'postpone-pills' },
      h('button', { type: 'button', class: 'pill', onclick: () => { close(); postponeTomorrow(item, fromKey); } }, tr('Tomorrow')),
      h('button', { type: 'button', class: 'pill', onclick: () => { close(); postponePick(item, fromKey); } }, tr('Pick date')))) : null;

  const form = h('form', { novalidate: true, onsubmit: submit },
    h('div', { class: 'grabber' }),
    h('div', { class: 'sheet-head' },
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': tr('Cancel'), onclick: close }, icon(ICONS.close)),
      h('span', { class: 'spacer' }),
      isNew
        ? segmented([['todo', tr('To-do')], ['event', tr('Event')]], type, (v) => { type = v; sync(); })
        : h('button', { type: 'button', class: 'icon-btn', 'aria-label': tr('Delete'), onclick: remove }, icon(ICONS.trash)),
      h('span', { class: 'spacer' }),
      h('button', { type: 'submit', class: 'icon-btn ok', 'aria-label': tr('Save') }, icon(ICONS.check))),
    h('div', { class: 'title-row' }, title, star),
    h('div', { class: 'fields' }, dateRow, ...todoRows, ...eventRows, field(tr('Repeat'), repeat), daysRow, untilRow, dueRow, share?.el),
    postponeRow,
    notes,
  );

  dialog.replaceChildren(form);
  sync();
  dialog.showModal(); // no auto-focus: the keyboard only opens when a field is tapped
}

// Tap outside the sheet to dismiss.
dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
