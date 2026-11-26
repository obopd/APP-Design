// Small bottom sheet to create or edit a to-do folder: name + underline color.
import { h, icon, ICONS } from './util.js';
import { cur, save, ensureCategoryPath, deleteCategory, folderHome } from './store.js';
import { ask } from './ui.js';
import { shareField } from './people.js';
import { tr, trn } from './i18n.js';

const dialog = document.getElementById('folder-sheet');

// null = default thin gray underline.
// Two rows of 10, ordered around the color wheel. Keep existing values (folders store them).
export const FOLDER_COLORS = [
  [null, tr('Gray')],
  ['var(--fg)', tr('Black')], // follows the theme, so it's white in dark mode
  ['#78716c', tr('Stone')],
  ['#92400e', tr('Brown')],
  ['#b91c1c', tr('Crimson')],
  ['#e11d48', tr('Red')],
  ['#fb7185', tr('Coral')],
  ['#ea580c', tr('Orange')],
  ['#f59e0b', tr('Amber')],
  ['#ca8a04', tr('Yellow')],
  ['#84cc16', tr('Lime')],
  ['#16a34a', tr('Green')],
  ['#047857', tr('Forest')],
  ['#0d9488', tr('Teal')],
  ['#0891b2', tr('Cyan')],
  ['#0ea5e9', tr('Sky')],
  ['#2563eb', tr('Blue')],
  ['#4f46e5', tr('Indigo')],
  ['#7c3aed', tr('Purple')],
  ['#db2777', tr('Pink')],
];

/**
 * openFolderSheet({ cat?, parent?, section?, onDone?(id), onCancel? })
 * New folder: "Academic/Biology" creates nested folders; the color goes on the last one.
 * Editing (cat) with onSubfolder(id): a button makes a folder inside it, then calls onSubfolder.
 */
export function openFolderSheet({ cat = null, parent = null, section = null, onDone = () => {}, onCancel = () => {}, onSubfolder = null } = {}) {
  let color = cat ? cat.color || null : null;
  let finished = false;

  const name = h('input', {
    type: 'text', maxlength: '40', value: cat ? cat.name : '', autocomplete: 'off', enterkeyhint: 'done',
    placeholder: tr('Folder name'), 'aria-label': tr('Folder name'),
  });

  const swatches = h('div', { class: 'swatches folder-colors', role: 'radiogroup', 'aria-label': tr('Underline color') });
  const paint = () => swatches.querySelectorAll('button').forEach((b) => b.setAttribute('aria-checked', String((b.dataset.c || null) === color)));
  for (const [c, label] of FOLDER_COLORS) {
    swatches.append(h('button', {
      type: 'button', role: 'radio', class: `swatch${c ? '' : ' gray'}`, 'aria-label': label,
      'data-c': c || '', style: c ? `background:${c}` : null,
      onclick: () => { color = c; paint(); },
    }));
  }
  paint();

  // Sharing a folder shares every to-do inside it (and in its sub-folders).
  const share = shareField(cat?.sharedWith || []);

  const close = () => dialog.close();

  const submit = (ev) => {
    ev.preventDefault();
    const text = name.value.trim();
    if (!text) { name.focus(); return; }
    let id;
    if (cat) {
      cat.name = text.replace(/\//g, '-');
      cat.color = color;
      id = cat.id;
    } else {
      const parentCat = parent ? cur().categories.find((c) => c.id === parent) : null;
      id = ensureCategoryPath(text, parent, section || (parentCat ? folderHome(parentCat) : null));
      cur().categories.find((c) => c.id === id).color = color;
    }
    if (share) cur().categories.find((c) => c.id === id).sharedWith = share.value();
    finished = true;
    save();
    close();
    onDone(id);
  };

  const remove = async () => {
    if (!await ask({ title: tr('Delete folder “{0}”?', cat.name), message: tr('Its to-dos move up a level.'), ok: tr('Delete'), danger: true })) return;
    finished = true;
    close();
    deleteCategory(cat.id);
  };

  const subfolder = () => {
    finished = true;
    close();
    openFolderSheet({ parent: cat.id, onDone: onSubfolder });
  };

  dialog.replaceChildren(h('form', { novalidate: true, onsubmit: submit },
    h('div', { class: 'grabber' }),
    h('div', { class: 'sheet-head' },
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': tr('Cancel'), onclick: close }, icon(ICONS.close)),
      h('span', { class: 'spacer' }),
      cat ? h('button', { type: 'button', class: 'icon-btn', 'aria-label': tr('Delete folder'), onclick: remove }, icon(ICONS.trash)) : null,
      cat && onSubfolder ? h('button', { type: 'button', class: 'icon-btn', 'aria-label': tr('New folder inside'), onclick: subfolder }, icon(ICONS.folderPlus)) : null,
      h('span', { class: 'spacer' }),
      h('button', { type: 'submit', class: 'icon-btn ok', 'aria-label': tr('Save') }, icon(ICONS.check))),
    h('div', { class: 'title-row' }, name),
    swatches,
    share ? h('div', { class: 'fields' }, share.el) : null));

  dialog.addEventListener('close', () => { if (!finished) onCancel(); }, { once: true });
  dialog.showModal();
}

dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
