// Study mode's Browse tab: search every card (Anki search syntax, see studysearch.js),
// open one to edit, or select several and change them together.
import { h, icon, ICONS } from './util.js';
import { ask, askText, pick, snack } from './ui.js';
import {
  searchCards, note, noteType, deck, deckPath, deckTree, setSuspended, setFlag, moveCards, forgetCards,
  deleteNotes, put, getItem,
} from './study.js';
import { renderCard, plain } from './cardtext.js';
import { dueLabel, dayOf } from './srs.js';
import { openNoteSheet, FLAGS } from './studyui.js';
import { tr, trn } from './i18n.js';

const SORTS = [['added', tr('Added')], ['due', tr('Due|study')], ['ivl', tr('Interval')], ['lapses', tr('Lapses')], ['front', 'A–Z']];
const PAGE = 150;
let query = '';
let sort = 'added';
let shown = PAGE;
let selecting = false;
let selected = new Set();
let rootEl = null;

/** Open Browse with a search filled in (from a deck's overview). */
export function browseFor(q) { query = q; shown = PAGE; selecting = false; selected = new Set(); }

const sorters = {
  added: (a, b) => (b.pos || 0) - (a.pos || 0),
  due: (a, b) => rank(a) - rank(b),
  ivl: (a, b) => (b.ivl || 0) - (a.ivl || 0),
  lapses: (a, b) => (b.lapses || 0) - (a.lapses || 0),
  front: (a, b) => frontOf(a).localeCompare(frontOf(b)),
};
function rank(c) { return c.state === 'new' ? 1e15 + (c.pos || 0) : c.due || 0; }
const frontCache = new Map();
function frontOf(c) {
  const key = `${c.id}:${note(c.note)?.mod || 0}`;
  if (!frontCache.has(key)) {
    const n = note(c.note);
    const t = n && noteType(n.type);
    const text = n ? plain(renderCard(t, n, c.ord).front) : '';
    // A card that's only a picture (e.g. image occlusion) still gets a name in the list.
    frontCache.set(key, text || (n && /<img/i.test(renderCard(t, n, c.ord).front) ? (t.io ? tr('Box {0}', c.ord + 1) : tr('Picture')) : text));
  }
  return frontCache.get(key);
}

function dueText(c) {
  if (c.suspended) return tr('suspended');
  if (c.state === 'new') return tr('new');
  if (c.state !== 'review') return tr('learning');
  const days = dayOf(c.due) - dayOf(Date.now());
  return days <= 0 ? tr('due') : tr('in {0}', dueLabel(0, days));
}

export function renderBrowse(root) {
  rootEl = root;
  const list = searchCards(query).sort(sorters[sort] || sorters.added);
  selected = new Set([...selected].filter((id) => getItem(id)));
  const input = h('input', {
    type: 'search', class: 'browse-search', value: query, placeholder: tr('Search: deck:… tag:… is:due'), autocomplete: 'off',
    autocapitalize: 'off', spellcheck: 'false', enterkeyhint: 'search', 'aria-label': tr('Search cards'),
    onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); query = e.target.value; shown = PAGE; renderBrowse(root); e.target.blur(); } },
  });
  const sortBtn = h('button', { class: 'pill', 'aria-label': tr('Sort'), onclick: async (e) => {
    const v = await pick(e.currentTarget, SORTS, sort);
    if (v) { sort = v; renderBrowse(root); }
  } }, SORTS.find(([v]) => v === sort)[1]);
  const selBtn = h('button', { class: 'pill', onclick: () => { selecting = !selecting; selected = new Set(); renderBrowse(root); } }, selecting ? tr('Done') : tr('Select'));

  const rows = list.slice(0, shown).map((c) => {
    const on = selected.has(c.id);
    return h('li', { class: `browse-row${c.suspended ? ' suspended' : ''}${on ? ' on' : ''}` },
      h('button', {
        class: 'browse-item', 'aria-pressed': selecting ? String(on) : null,
        onclick: () => {
          if (selecting) { if (on) selected.delete(c.id); else selected.add(c.id); renderBrowse(root); return; }
          openNoteSheet({ noteId: c.note, onSaved: () => renderBrowse(root) });
        },
      },
      selecting ? h('span', { class: `sel-box${on ? ' on' : ''}` }, on ? icon(ICONS.check) : null) : null,
      h('span', { class: 'browse-text' },
        h('span', { class: 'browse-front' }, frontOf(c) || '(empty)'),
        h('small', {}, deckPath(c.deck) || '—')),
      c.flag ? h('span', { class: `flag-dot flag-${c.flag}` }) : null,
      h('small', { class: 'browse-due' }, dueText(c))));
  });

  const bar = selecting && selected.size ? bulkBar(root) : null;
  root.replaceChildren(h('div', { class: `settings study-page browse${bar ? ' has-bulk' : ''}` },
    h('div', { class: 'page-sticky' },
      h('div', { class: 'page-head' }, h('h1', { class: 'display' }, tr('Browse')),
        h('span', { class: 'head-btns' }, sortBtn, selBtn)),
      input,
      h('p', { class: 'set-note browse-count' }, `${list.length} card${list.length === 1 ? '' : 's'}${selecting ? ` · ${selected.size} selected` : ''}`,
        selecting && list.length ? h('button', { class: 'link-btn', onclick: () => {
          selected = selected.size === list.length ? new Set() : new Set(list.map((c) => c.id));
          renderBrowse(root);
        } }, selected.size === list.length ? tr('Select none') : tr('Select all')) : null)),
    rows.length ? h('ul', { class: 'browse-list' }, rows) : h('p', { class: 'set-note' }, query ? tr('No cards match.') : tr('No cards yet.')),
    list.length > shown ? h('button', { class: 'pill more-btn', onclick: () => { shown += PAGE; renderBrowse(root); } }, tr('Show more ({0})', list.length - shown)) : null),
  ...(bar ? [bar] : []));
}

function bulkBar(root) {
  const cs = () => [...selected].map(getItem).filter(Boolean);
  const done = (msg) => { snack(msg); renderBrowse(root); };
  const act = async (e) => {
    const v = await pick(e.currentTarget, [
      ['suspend', tr('Suspend')], ['unsuspend', tr('Unsuspend')], ['flag', tr('Flag…')], ['move', tr('Change deck…')],
      ['tag', tr('Add tags…')], ['untag', tr('Remove tags…')], ['forget', tr('Reset to new')], ['delete', tr('Delete notes')],
    ]);
    const list = cs();
    if (!v || !list.length) return;
    if (v === 'suspend') { setSuspended(list, true); done(tr('Suspended {0}', list.length)); }
    if (v === 'unsuspend') { setSuspended(list, false); done(tr('Unsuspended {0}', list.length)); }
    if (v === 'flag') {
      const f = await pick(e.currentTarget, FLAGS);
      if (f !== undefined) { setFlag(list, f); done(tr('Flag changed')); }
    }
    if (v === 'move') {
      const d = await pick(e.currentTarget, deckTree().filter(({ deck: x }) => !x.filtered).map(({ deck: x, depth }) => [x.id, `${' '.repeat(depth * 2)}${x.name}`]));
      if (d) { moveCards(list, d); done(tr('Moved to {0}', deck(d).name)); }
    }
    if (v === 'tag' || v === 'untag') {
      const t = await askText({ title: v === 'tag' ? tr('Add tags') : tr('Remove tags'), placeholder: tr('tag1 tag2'), ok: v === 'tag' ? tr('Add') : tr('Remove') });
      if (!t) return;
      const tags = t.split(/\s+/).filter(Boolean);
      const ns = [...new Set(list.map((c) => c.note))].map(note).filter(Boolean);
      put(...ns.map((n) => ({ ...n, tags: v === 'tag' ? [...new Set([...n.tags, ...tags])] : n.tags.filter((x) => !tags.includes(x)) })));
      done(v === 'tag' ? tr('Tags added') : tr('Tags removed'));
    }
    if (v === 'forget') {
      if (await ask({ title: trn(list.length, 'Reset 1 card to new?', 'Reset {0} cards to new?'), message: tr('Their progress is cleared (history stays).'), ok: tr('Reset'), danger: true })) {
        forgetCards(list);
        done(tr('Reset to new'));
      }
    }
    if (v === 'delete') {
      const nids = [...new Set(list.map((c) => c.note))];
      if (await ask({ title: trn(nids.length, 'Delete 1 note?', 'Delete {0} notes?'), message: tr('All their cards are deleted too.'), ok: tr('Delete'), danger: true })) {
        deleteNotes(nids);
        selected = new Set();
        done(tr('Deleted'));
      }
    }
  };
  return h('div', { class: 'bulk-bar' },
    h('span', {}, `${selected.size} selected`),
    h('button', { class: 'pill', onclick: act }, tr('Actions')));
}

export const redrawBrowse = () => { if (rootEl && !rootEl.hidden) renderBrowse(rootEl); };
