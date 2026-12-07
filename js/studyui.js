// Study mode screens: the deck list (Decks tab), a deck's overview, the review screen,
// and the sheets to add / edit notes, set deck options, start a custom study session and
// see a card's info.
import { h, icon, ICONS, fmt } from './util.js';
import { ask, tell, askText, pick, selectButton, snack, openLayer } from './ui.js';
import {
  decks, deck, deckTree, deckIds, childDecks, deckPath, addDeck, deleteDeck, put, presets, presetOf, noteTypes, noteType,
  note, cardsOfNote, addNote, updateNote, deleteNotes, duplicateOf, answerCard, bury, setSuspended, setFlag,
  dueCounts, nextCard, reviewsOf, getItem, studyStatus, defaultDeck, uid, remove, shownName,
} from './study.js';
import { renderCard, safeFragment, cleanHtml, plain, styleClass } from './cardtext.js';
import { openNoteTypes } from './studytypes.js';
import { paintOcclusion, occlusionEditor } from './occlusion.js';
import { preview, dueLabel, currentR, withDefaults, dayOf } from './srs.js';
import { fillMedia, pickImage, uploadState } from './studymedia.js';
import { tr, trn } from './i18n.js';
import { syncBack } from './platform.js';

const sounds = (html) => [...String(html).matchAll(/\[sound:([^\]]+)\]/g)].map((m) => m[1].trim());

const sheet = document.getElementById('study-sheet');
sheet.addEventListener('click', (e) => { if (e.target === sheet) sheet.close(); });

export const FLAGS = [[0, tr('No flag')], [1, tr('Red')], [2, tr('Orange')], [3, tr('Green')], [4, tr('Blue')], [5, tr('Pink')], [6, tr('Turquoise')], [7, tr('Purple')]];
const flagDot = (n) => (n ? h('span', { class: `flag-dot flag-${n}`, 'aria-label': `${FLAGS[n][1]} flag` }) : null);
const countTrio = (c) => h('span', { class: 'trio', 'aria-label': tr('{0} new, {1} learning, {2} to review', c.new, c.learn, c.review) },
  h('span', { class: 'n-new', 'data-zero': c.new ? null : '1' }, String(c.new)),
  h('span', { class: 'n-learn', 'data-zero': c.learn ? null : '1' }, String(c.learn)),
  h('span', { class: 'n-review', 'data-zero': c.review ? null : '1' }, String(c.review)));

// The study logo at the top of Decks: tap to switch mode (the calendar's logo isn't here).
let modeMenu = () => {};
export const setModeMenu = (fn) => { modeMenu = fn; };
function modeButton() {
  const art = document.querySelector('#brand .brand-study')?.cloneNode(true);
  if (art) art.setAttribute('class', 'mode-art');
  return h('button', { class: 'mode-btn', 'aria-label': tr('Switch mode'), onclick: (e) => modeMenu(e.currentTarget) }, art);
}

let openDeckId = null; // the deck whose overview shows in the Decks tab
let rerender = () => {};

/* ---------- Decks tab ---------- */

export function renderDecks(root, { onImport }) {
  rerender = () => renderDecks(root, { onImport });
  if (session) return; // the review screen is on top
  if (openDeckId && !deck(openDeckId)) openDeckId = null;
  // Android Back: a deck's page → its parent deck (or the list).
  syncBack('deck', !!openDeckId, () => { const d = deck(openDeckId); openDeckId = d?.parent && deck(d.parent) ? d.parent : null; rerender(); });
  if (openDeckId) { root.replaceChildren(overview(openDeckId)); return; }
  const tree = deckTree();
  const missing = studyStatus() === 'missing';
  root.replaceChildren(h('div', { class: 'settings study-page' },
    h('div', { class: 'page-head' },
      h('span', { class: 'head-title' }, modeButton(), h('h1', { class: 'display' }, tr('Decks'))),
      h('span', { class: 'head-btns' },
        h('button', { class: 'icon-btn page-add', 'aria-label': tr('Import from Anki'), onclick: onImport }, icon(ICONS.download)),
        h('button', { class: 'icon-btn page-add section-folder', 'aria-label': tr('New deck'), onclick: () => newDeck(null) }, icon(ICONS.folderPlus)),
        h('button', { class: 'icon-btn page-add', 'aria-label': tr('Add card'), onclick: () => openNoteSheet() }, icon(ICONS.plus)))),
    missing ? h('p', { class: 'set-note' }, tr('Saved on this phone only: run supabase/study.sql in Supabase to sync.')) : null,
    uploadState().running ? h('p', { class: 'set-note upload-note' }, tr('Uploading images {0} / {1}', uploadState().done, uploadState().total))
      : uploadState().full ? h('p', { class: 'set-note upload-note' }, tr('Picture space is full (300 MB). New pictures stay on this phone.')) : null,
    tree.length
      ? h('ul', { class: 'deck-list' }, tree.map(({ deck: d, depth }) => deckRow(d, depth)).filter(Boolean))
      : h('p', { class: 'set-note study-empty' }, tr('No decks yet. Tap + to add a card, or ↓ to bring in an Anki deck.')),
  ));
}

function hiddenByParent(d) {
  for (let p = deck(d.parent), i = 0; p && i < 20; p = deck(p.parent), i += 1) if (p.collapsed) return true;
  return false;
}

function deckRow(d, depth) {
  if (hiddenByParent(d)) return null;
  const kids = childDecks(d.id).length;
  return h('li', { class: `deck-row${d.filtered ? ' filtered' : ''}`, style: `--depth:${depth}` },
    kids ? h('button', {
      class: `deck-fold${d.collapsed ? '' : ' open'}`, 'aria-label': d.collapsed ? tr('Open {0}', d.name) : tr('Close {0}', d.name),
      onclick: () => put({ ...d, collapsed: !d.collapsed }),
    }, icon(ICONS.right)) : h('span', { class: 'deck-fold' }),
    h('button', { class: 'deck-name', onclick: () => { openDeckId = d.id; rerender(); } }, d.name),
    countTrio(dueCounts(d.id)));
}

async function newDeck(parent) {
  const name = await askText({ title: parent ? tr('New deck in {0}', deck(parent).name) : tr('New deck'), placeholder: tr('e.g. Biology'), ok: tr('Create') });
  if (name && name.trim()) addDeck(name, parent);
}

/* ---------- Deck overview ---------- */

function overview(id) {
  const d = deck(id);
  const c = dueCounts(id);
  const total = c.new + c.learn + c.review;
  const more = async (e) => {
    const anchor = e.currentTarget;
    const v = await pick(anchor, [
      ...(d.filtered ? [] : [['sub', tr('Add subdeck')], ['move', tr('Move into…')], ['rename', tr('Rename')]]),
      ['delete', d.filtered ? tr('Delete session') : tr('Delete deck')],
    ]);
    if (v === 'sub') newDeck(id);
    if (v === 'move') {
      // Any other deck (not itself or one of its own subdecks), or the top of the list.
      const own = new Set(deckIds(id));
      const to = await pick(anchor, [['', tr('Top level')], ...deckTree().filter(({ deck: x }) => !x.filtered && !own.has(x.id))
        .map(({ deck: x, depth }) => [x.id, `${'\u2002'.repeat(depth * 2)}${x.name}`])], d.parent || '');
      if (to !== undefined && (to || null) !== (d.parent || null)) {
        put({ ...d, parent: to || null });
        snack(to ? tr('Moved into {0}', deck(to).name) : tr('Moved to the top level'));
      }
    }
    if (v === 'rename') {
      const name = await askText({ title: tr('Rename deck'), value: d.name, ok: tr('Save') });
      if (name && name.trim()) put({ ...d, name: name.trim().replace(/::/g, ' ') });
    }
    if (v === 'delete') {
      const ok = await ask(d.filtered
        ? { title: tr('Delete “{0}”?', d.name), message: tr('The cards stay in their own decks.'), ok: tr('Delete'), danger: true }
        : { title: tr('Delete “{0}”?', d.name), message: tr('Its subdecks and all their cards are deleted too.'), ok: tr('Delete'), danger: true });
      if (ok) { (d.filtered ? remove(id) : deleteDeck(id)); openDeckId = null; rerender(); }
    }
  };
  return h('div', { class: 'settings study-page deck-overview' },
    h('div', { class: 'page-head' },
      h('button', { class: 'icon-btn back-btn', 'aria-label': tr('Decks'), onclick: () => { openDeckId = d.parent && deck(d.parent) ? d.parent : null; rerender(); } }, icon(ICONS.left)),
      h('button', { class: 'icon-btn', 'aria-label': tr('More'), onclick: more }, icon(ICONS.more))),
    h('h1', { class: 'display ov-title' }, deckPath(id) || d.name),
    d.filtered ? h('p', { class: 'set-note ov-query' }, d.filtered.query) : null,
    h('div', { class: 'ov-counts' },
      h('div', {}, h('b', { class: 'display n-new' }, String(c.new)), h('small', {}, tr('New'))),
      h('div', {}, h('b', { class: 'display n-learn' }, String(c.learn)), h('small', {}, tr('Learning'))),
      h('div', {}, h('b', { class: 'display n-review' }, String(c.review)), h('small', {}, tr('To review')))),
    h('button', { class: 'study-now', disabled: !total && !nextCard(id).wait, onclick: () => startSession(id) },
      total ? tr('Study now') : nextCard(id).wait ? tr('Learning cards later today') : tr('Done for today')),
    h('div', { class: 'ov-actions' },
      d.filtered ? null : h('button', { class: 'pill', onclick: () => openNoteSheet({ deckId: id }) }, tr('Add')),
      h('button', { class: 'pill', onclick: () => browseHook(d.filtered ? d.filtered.query : `deck:"${deckPath(id)}"`) }, tr('Browse')),
      d.filtered ? null : h('button', { class: 'pill', onclick: () => openOptions(id) }, tr('Options')),
      d.filtered ? null : h('button', { class: 'pill', onclick: () => openCustomStudy(id) }, tr('Custom study'))),
    childDecks(id).length ? h('ul', { class: 'deck-list ov-subdecks' }, deckTree(id).map(({ deck: s, depth }) => deckRow(s, depth)).filter(Boolean)) : null);
}

let browseHook = () => {};
export const setBrowseHook = (fn) => { browseHook = fn; };
export const showDeck = (id) => { openDeckId = id; rerender(); };

/* ---------- Review ---------- */

let session = null; // { deckId, card, shown, start, seen, answered, undo, root, wait }
let keyHandler = null;

function startSession(deckId) {
  const root = document.getElementById('view-decks');
  session = { deckId, seen: new Set(), answered: 0, undo: null, root, card: null, shown: false, timer: 0 };
  document.body.classList.add('studying');
  syncBack('review', true, () => endSession()); // Android Back ends the session
  showNext();
  keyHandler = (e) => onKey(e);
  document.addEventListener('keydown', keyHandler);
}

function endSession() {
  if (!session) return;
  clearTimeout(session.timer);
  document.removeEventListener('keydown', keyHandler);
  document.body.classList.remove('studying');
  session = null;
  syncBack('review', false);
  rerender();
}

function showNext() {
  clearTimeout(session.timer);
  const next = nextCard(session.deckId, Date.now(), session.seen, session.answered);
  session.card = next.card || null;
  session.shown = false;
  session.typed = '';
  session.start = Date.now();
  session.wait = next.wait || null;
  if (session.wait) session.timer = setTimeout(() => session && !session.card && showNext(), Math.max(1000, session.wait - Date.now() + 500));
  paintReview();
}

function paintReview() {
  const s = session;
  const c = dueCounts(s.deckId, Date.now(), s.seen);
  const top = h('div', { class: 'rv-top' },
    h('button', { class: 'icon-btn', 'aria-label': tr('Close'), onclick: endSession }, icon(ICONS.close)),
    countTrio(c),
    h('span', { class: 'rv-tools' },
      s.undo ? h('button', { class: 'icon-btn', 'aria-label': tr('Undo'), onclick: undoLast }, icon(ICONS.undo)) : null,
      s.card ? h('button', { class: 'icon-btn', 'aria-label': tr('Card menu'), onclick: (e) => cardMenu(e.currentTarget) }, icon(ICONS.more)) : null));
  if (!s.card) {
    const later = s.wait ? tr('Next learning card at {0}.', fmt({ hour: 'numeric', minute: '2-digit' }).format(new Date(s.wait))) : '';
    page(s, true, top,
      h('div', { class: 'rv-done' },
        h('p', { class: 'display rv-done-title' }, s.wait ? tr('Almost done') : tr('Done for today')),
        h('p', { class: 'set-note' }, later || tr('Come back tomorrow, or start a custom study session.')),
        h('div', { class: 'ov-actions' },
          deck(s.deckId)?.filtered ? null : h('button', { class: 'pill', onclick: () => { const id = s.deckId; endSession(); openCustomStudy(id); } }, tr('Custom study')),
          h('button', { class: 'pill', onclick: endSession }, tr('Back|nav')))));
    return;
  }
  const n = note(s.card.note);
  const type = noteType(n?.type);
  const html = renderCard(type, n || { fields: {}, tags: [] }, s.card.ord, { deck: deckPath(s.card.deck) });
  const face = h('div', { class: `rv-card ${styleClass(type)}`.trim() }, safeFragment(s.shown ? html.back : html.front, { card: true }));
  // Type-in: a field on the front, a comparison on the back.
  face.querySelectorAll('.typein').forEach((slot, i) => {
    if (i > 0) { slot.remove(); return; }
    if (!s.shown) {
      const input = h('input', {
        type: 'text', class: 'typein-input', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false',
        enterkeyhint: 'done', placeholder: tr('Type the answer'), 'aria-label': tr('Your answer'), value: s.typed,
        oninput: (e) => { s.typed = e.target.value; },
        onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); reveal(); } },
      });
      slot.replaceWith(input);
    } else slot.replaceWith(typeResult(s.typed, html.expected || ''));
  });
  const flag = s.card.flag ? h('span', { class: `rv-flag flag-${s.card.flag}`, 'aria-label': `${FLAGS[s.card.flag][1]} flag` }) : null;
  const bottom = s.shown
    ? h('div', { class: 'rv-answers' }, preview(s.card, presetOf(s.card.deck)).map(({ rating, label }) => h('button', {
      class: `rv-btn r${rating}`, onclick: () => answerNow(rating), 'aria-label': `${[tr('Again'), tr('Hard'), tr('Good'), tr('Easy')][rating - 1]}, ${label}`,
    }, h('small', {}, label), h('span', {}, [tr('Again'), tr('Hard'), tr('Good'), tr('Easy')][rating - 1]))))
    : h('div', { class: 'rv-answers' }, h('button', { class: 'rv-show', onclick: reveal }, tr('Show answer')));
  if (type.io && n) paintOcclusion(face, type, n, s.card.ord, s.shown);
  page(s, false, top, h('div', { class: 'rv-scroll' }, flag, face), bottom);
  // Sounds play by themselves when a side appears: the front's first, then the answer's own.
  const front = sounds(html.front);
  fillMedia(face, { autoplay: s.shown ? sounds(html.back).find((n) => !front.includes(n)) || false : true });
}

// The review page is made once per session (it slides in once); each card only swaps its
// contents.
function page(s, done, ...kids) {
  if (!s.page || !s.root.contains(s.page)) {
    s.page = h('div', { class: 'study-review' });
    s.root.replaceChildren(s.page);
  }
  s.page.classList.toggle('done', done);
  s.page.replaceChildren(...kids);
}

function typeResult(typed, expected) {
  const a = typed.trim();
  const b = expected.trim();
  if (a && a.toLowerCase() === b.toLowerCase()) return h('span', { class: 'typed ok' }, b);
  return h('span', { class: 'typed' },
    a ? h('s', { class: 'typed-wrong' }, a) : h('span', { class: 'typed-none' }, tr('(no answer)')),
    ' → ', h('span', { class: 'typed-right' }, b));
}

function reveal() {
  if (!session?.card || session.shown) return;
  session.shown = true;
  paintReview();
}

function answerNow(rating) {
  const s = session;
  if (!s?.card || !s.shown) return;
  const card = getItem(s.card.id) || s.card;
  const undo = answerCard(card, rating, Date.now() - s.start);
  s.seen.add(card.id);
  s.answered += 1;
  s.undo = () => {
    const before = undo();
    s.seen.delete(card.id);
    s.answered = Math.max(0, s.answered - 1);
    s.card = before;
    s.shown = false;
    s.start = Date.now();
    s.undo = null;
    paintReview();
  };
  showNext();
}
function undoLast() { session?.undo?.(); }

async function cardMenu(anchor) {
  const s = session;
  const c = getItem(s.card.id) || s.card;
  const v = await pick(anchor, [
    ['edit', tr('Edit note')], ['flag', tr('Flag…')], ['bury', tr('Bury card')], ['burynote', tr('Bury note')],
    ['suspend', tr('Suspend card')], ['info', tr('Card info')],
  ]);
  if (!v || !session) return;
  if (v === 'edit') { openNoteSheet({ noteId: c.note, onSaved: () => session && paintReview() }); return; }
  if (v === 'info') { openCardInfo(c); return; }
  if (v === 'flag') {
    const f = await pick(anchor, FLAGS, c.flag || 0);
    if (f !== undefined) { setFlag([c], f); s.card = getItem(c.id); paintReview(); }
    return;
  }
  if (v === 'bury') { bury([c]); snack(tr('Buried until tomorrow')); }
  if (v === 'burynote') { bury(cardsOfNote(c.note)); snack(tr('Note buried until tomorrow')); }
  if (v === 'suspend') { setSuspended([c], true); snack(tr('Suspended')); }
  s.undo = null;
  showNext();
}

// Computers: Space / Enter shows the answer (then = Good), 1–4 answer, Z undoes, Esc closes.
function onKey(e) {
  if (!session || e.metaKey || e.ctrlKey || e.altKey) return;
  if (document.querySelector('dialog[open]')) return;
  const typing = e.target.closest?.('input, textarea, [contenteditable="true"]');
  if (e.key === 'Escape') { e.preventDefault(); endSession(); return; }
  if (typing) return;
  if ((e.key === ' ' || e.key === 'Enter') && session.card) { e.preventDefault(); if (session.shown) answerNow(3); else reveal(); return; }
  if (/^[1-4]$/.test(e.key) && session.shown) { e.preventDefault(); answerNow(Number(e.key)); return; }
  if (e.key === 'z' || e.key === 'Z') { e.preventDefault(); undoLast(); }
}

/* ---------- Add / edit note ---------- */

let noteBox = null;   // the open sheet's fields
let noteRange = null; // where the cursor was in them
document.addEventListener('selectionchange', () => {
  const sel = window.getSelection();
  if (noteBox && sel.rangeCount && noteBox.contains(sel.anchorNode)) noteRange = sel.getRangeAt(0).cloneRange();
});

// Enter in a field: a plain line break with the cursor on the new line. Safari's own new
// line can be an empty block with no height yet, so the cursor showed below the field; a
// line at the very end gets a second <br> so it really exists (cleanHtml drops the extra).
function newLine(ed) {
  const sel = window.getSelection();
  if (!sel.rangeCount || !ed.contains(sel.anchorNode)) return;
  const r = sel.getRangeAt(0);
  r.deleteContents();
  const br = document.createElement('br');
  r.insertNode(br);
  const rest = document.createRange();
  rest.setStartAfter(br);
  rest.setEnd(ed, ed.childNodes.length);
  const tail = rest.cloneContents();
  if (!tail.textContent && !tail.querySelector('br, img')) br.after(document.createElement('br'));
  const at = document.createRange();
  at.setStartAfter(br);
  at.collapse(true);
  sel.removeAllRanges();
  sel.addRange(at);
  ed.dispatchEvent(new Event('input', { bubbles: true }));
  // Keep the new line in sight inside the field.
  const line = br.nextSibling?.nodeType === 1 ? br.nextSibling.getBoundingClientRect() : at.getBoundingClientRect();
  const box = ed.getBoundingClientRect();
  if (line.bottom > box.bottom - 8) ed.scrollTop += line.bottom - box.bottom + 12;
}

/**
 * openNoteSheet({ noteId?, deckId?, typeId?, onSaved? }) — adding stays open for the next
 * note (like Anki); editing closes on save.
 */
export function openNoteSheet({ noteId = null, deckId = null, typeId = null, onSaved = () => {} } = {}) {
  const editing = noteId ? note(noteId) : null;
  const lastType = localStorage.getItem('planner.studytype');
  let type = noteType(editing?.type || typeId || lastType || 'nt-basic');
  const typeBtn = selectButton(noteTypes().map((t) => [t.id, shownName(t.name)]), type.id);
  const deckBtn = selectButton([], '');
  const fillDecks = (sel) => {
    const opts = deckTree().filter(({ deck: d }) => !d.filtered).map(({ deck: d, depth }) => [d.id, `${'\u2002'.repeat(depth * 2)}${d.name}`]);
    deckBtn.setOptions(opts.length ? opts : [['', tr('Default')]], opts.length ? sel || opts[0][0] : '');
  };
  const firstDeck = deckId || (editing && cardsOfNote(editing.id)[0]?.deck) || localStorage.getItem('planner.studydeck') || decks().find((d) => !d.filtered)?.id || '';
  fillDecks(deck(firstDeck) && !deck(firstDeck).filtered ? firstDeck : '');
  const tags = h('input', { type: 'text', class: 'tags-input', placeholder: tr('Tags (space between)'), autocomplete: 'off', autocapitalize: 'off', 'aria-label': tr('Tags'), value: (editing?.tags || []).join(' ') });
  const dupe = h('p', { class: 'dupe-note', hidden: true }, tr('Duplicate: another note already has this.'));
  const fieldsBox = h('div', { class: 'note-fields' });
  let editors = {};
  let io = null; // image occlusion: the picture and its boxes

  const checkDupe = () => {
    const first = editors[type.fields[0]];
    dupe.hidden = !first || !duplicateOf(type.id, first.innerHTML, editing?.id);
  };
  const buildFields = (values = {}) => {
    editors = {};
    io = type.io ? occlusionEditor({ image: (String(values[type.io.image] || '').match(/<img[^>]*?\ssrc\s*=\s*"([^"]+)"/i) || [])[1] || null, text: values[type.io.occl] || '' }) : null;
    const shown = type.fields.filter((f) => !io || (f !== type.io.occl && f !== type.io.image));
    fieldsBox.replaceChildren(...(io ? [io.el] : []), ...shown.map((f, i) => {
      const ed = h('div', { class: 'field-edit', contenteditable: 'true', role: 'textbox', 'aria-multiline': 'true', 'aria-label': shownName(f), 'data-field': f });
      ed.append(safeFragment(values[f] || ''));
      fillMedia(ed);
      if (i === 0) ed.addEventListener('input', checkDupe);
      ed.addEventListener('beforeinput', (e) => {
        if (e.inputType !== 'insertParagraph' && e.inputType !== 'insertLineBreak') return;
        e.preventDefault();
        newLine(ed);
      });
      editors[f] = ed;
      return h('div', { class: 'note-field' }, h('span', { class: 'note-field-name' }, shownName(f)), ed);
    }));
    checkDupe();
  };
  buildFields(editing?.fields || {});
  // Switch to another (or an edited) note type, keeping what was typed: same-named fields,
  // else in order.
  const retype = (id) => {
    const old = Object.fromEntries(Object.entries(editors).map(([k, el]) => [k, el.innerHTML]));
    const oldOrder = type.fields.filter((f) => editors[f]).map((f) => old[f]);
    if (io) Object.assign(old, ioFields());
    type = noteType(id);
    buildFields(Object.fromEntries(type.fields.filter((f) => !type.io || (f !== type.io.occl && f !== type.io.image)).map((f, i) => [f, old[f] ?? oldOrder[i] ?? ''])
      .concat(type.io ? [[type.io.occl, old[type.io.occl] || ''], [type.io.image, old[type.io.image] || '']] : [])));
    toolbarPaint();
  };
  typeBtn.addEventListener('change', () => retype(typeBtn.value));
  const typesBtn = h('button', {
    type: 'button', class: 'icon-btn nt-open', 'aria-label': tr('Note types'),
    onclick: () => openNoteTypes({ typeId: type.id, onClose: () => {
      const id = noteTypes().some((t) => t.id === type.id) ? type.id : 'nt-basic';
      typeBtn.setOptions(noteTypes().map((t) => [t.id, shownName(t.name)]), id);
      retype(id);
    } }),
  }, icon(ICONS.cards));

  // Formatting (works on the field being typed in): bold, italic, underline, cloze.
  let lastEd = null;
  fieldsBox.addEventListener('focusin', (e) => { if (e.target.classList?.contains('field-edit')) lastEd = e.target; });
  const fmtBtn = (label, glyph, cls, run) => h('button', {
    type: 'button', class: `fmt-btn ${cls}`, 'aria-label': label,
    onpointerdown: (e) => e.preventDefault(), // keep the keyboard and selection
    onclick: run,
  }, glyph);
  const clozeBtn = fmtBtn(tr('Cloze'), '[…]', 'fmt-cloze', () => {
    const ed = lastEd || editors[type.fields[0]];
    if (!ed) return;
    const used = [...(ed.innerHTML.matchAll(/\{\{c(\d+)::/g))].map((m) => Number(m[1]));
    const n = (used.length ? Math.max(...used) : 0) + 1;
    const sel = window.getSelection();
    if (sel.rangeCount && ed.contains(sel.anchorNode)) {
      const text = sel.toString();
      document.execCommand('insertText', false, `{{c${n}::${text}}}`);
    } else {
      ed.append(document.createTextNode(` {{c${n}::}}`));
    }
  });
  // A photo goes where the cursor was (or at the end of the last field typed in).
  noteBox = fieldsBox;
  noteRange = null;
  const photoBtn = h('button', {
    type: 'button', class: 'fmt-btn fmt-img', 'aria-label': tr('Add photo'), onpointerdown: (e) => e.preventDefault(),
    onclick: async () => {
      const ed = lastEd || editors[type.fields[0]];
      const name = await pickImage();
      if (!name || !ed) return;
      const img = h('img', { class: 'card-img', 'data-media': name, alt: '' });
      if (noteRange && ed.contains(noteRange.startContainer)) { noteRange.collapse(false); noteRange.insertNode(img); } else ed.append(img);
      fillMedia(ed);
      checkDupe();
    },
  }, icon(ICONS.image));
  const toolbar = h('div', { class: 'fmt-bar' },
    photoBtn,
    fmtBtn(tr('Bold'), 'B', 'fmt-b', () => document.execCommand('bold')),
    fmtBtn(tr('Italic'), 'I', 'fmt-i', () => document.execCommand('italic')),
    fmtBtn(tr('Underline'), 'U', 'fmt-u', () => document.execCommand('underline')),
    clozeBtn);
  const toolbarPaint = () => { clozeBtn.hidden = !type.cloze || !!type.io; photoBtn.hidden = !!type.io; };
  toolbarPaint();

  const ioFields = () => ({ [type.io.occl]: io.field(!editing), [type.io.image]: io.image() ? `<img src="${io.image().replace(/&/g, '&amp;').replace(/"/g, '&quot;')}">` : '' });
  const read = () => ({
    ...Object.fromEntries(type.fields.filter((f) => editors[f]).map((f) => [f, cleanHtml(editors[f].innerHTML)])),
    ...(io ? ioFields() : {}),
  });
  const close = () => sheet.close();
  const submit = (ev) => {
    ev.preventDefault();
    const fields = read();
    if (io && !io.image()) { tell(tr('No picture yet'), tr('Tap Picture to choose one.')); return; }
    if (io && !io.count()) { tell(tr('Nothing hidden yet'), tr('Drag over a part of the picture to hide it. Each box is one card.')); return; }
    if (!io && !plain(fields[type.fields[0]])) { tell(tr('Nothing to add'), tr('Fill in “{0}” first.', type.fields[0])); return; }
    if (type.cloze && !/\{\{c\d+::/.test(Object.values(fields).join(' '))) {
      tell(tr('No cloze yet'), tr('Select a word and tap […] to hide it, or type {{c1::word}}.'));
      return;
    }
    const d = deckBtn.value || defaultDeck().id;
    localStorage.setItem('planner.studytype', type.id);
    localStorage.setItem('planner.studydeck', d);
    if (editing) {
      if (editing.type !== type.id) editing.type = type.id;
      updateNote(editing, fields, tags.value, d);
      close();
      onSaved();
      return;
    }
    const { cards: made } = addNote(type.id, fields, tags.value, d);
    if (!made.length) { tell(tr('No cards made'), tr('This note type made no cards from what was typed.')); return; }
    snack(trn(made.length, 'Added a card', 'Added {0} cards'));
    buildFields({});
    onSaved();
  };
  const del = async () => {
    if (!await ask({ title: tr('Delete this note?'), message: trn(cardsOfNote(editing.id).length, 'Its card and its history are deleted.', 'Its {0} cards and their history are deleted.'), ok: tr('Delete'), danger: true })) return;
    deleteNotes([editing.id]);
    close();
    onSaved();
  };

  sheet.replaceChildren(h('form', { novalidate: true, onsubmit: submit },
    h('div', { class: 'grabber' }),
    h('div', { class: 'sheet-head' },
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': tr('Close'), onclick: close }, icon(ICONS.close)),
      h('span', { class: 'spacer' }),
      h('span', { class: 'sheet-title display' }, editing ? tr('Edit') : tr('Add')),
      h('span', { class: 'spacer' }),
      editing ? h('button', { type: 'button', class: 'icon-btn', 'aria-label': tr('Delete note'), onclick: del }, icon(ICONS.trash)) : null,
      h('button', { type: 'submit', class: 'icon-btn ok', 'aria-label': editing ? tr('Save') : tr('Add') }, icon(ICONS.check))),
    h('div', { class: 'fields' },
      h('div', { class: 'field' }, h('span', {}, tr('Type|note')), h('span', { class: 'field-ctl' }, typeBtn, typesBtn)),
      h('div', { class: 'field' }, h('span', {}, tr('Deck')), deckBtn)),
    toolbar,
    fieldsBox,
    dupe,
    tags,
    editing ? h('div', { class: 'info-actions' }, cardsOfNote(editing.id).map((c) => h('button', {
      type: 'button', class: 'pill', onclick: () => openCardInfo(c),
    }, tr('Card {0} info', c.ord + 1)))) : null));
  sheet.showModal(); // no focus: the keyboard opens when a field is tapped
}

/* ---------- Deck options (presets) ---------- */

export function openOptions(deckId) {
  const d = deck(deckId);
  let preset = { ...withDefaults(presetOf(deckId)), id: d.preset || 'preset-default' };
  const num = (v, label, step = '1') => h('input', { type: 'number', inputmode: 'decimal', step, value: String(v), 'aria-label': label, class: 'opt-num' });
  const steps = (v, label) => h('input', { type: 'text', value: v.map((m) => (m >= 1440 && m % 1440 === 0 ? `${m / 1440}d` : m >= 60 && m % 60 === 0 ? `${m / 60}h` : `${m}m`)).join(' '), 'aria-label': label, class: 'opt-steps', autocapitalize: 'off' });
  const parseSteps = (s) => s.split(/[\s,]+/).filter(Boolean).map((x) => {
    const m = x.match(/^([\d.]+)\s*([smhd]?)$/i);
    if (!m) return null;
    const n = Number(m[1]);
    return { s: n / 60, m: n, h: n * 60, d: n * 1440, '': n }[m[2].toLowerCase()];
  }).filter((x) => x && x > 0);
  const presetBtn = selectButton([...presets().map((p) => [p.id, shownName(p.name)]), ['__new', tr('New preset…')]], preset.id);
  const f = {};
  const build = () => {
    f.newPerDay = num(preset.newPerDay, tr('New cards per day'));
    f.reviewsPerDay = num(preset.reviewsPerDay, tr('Maximum reviews per day'));
    f.learnSteps = steps(preset.learnSteps, tr('Learning steps'));
    f.relearnSteps = steps(preset.relearnSteps, tr('Relearning steps'));
    f.scheduler = selectButton([['fsrs', 'FSRS'], ['sm2', tr('SM-2 (older)')]], preset.scheduler);
    f.retention = num(preset.retention, tr('Desired retention'), '0.01');
    f.graduatingIvl = num(preset.graduatingIvl, tr('Graduating interval'));
    f.easyIvl = num(preset.easyIvl, tr('Easy interval'));
    f.startEase = num(preset.startEase, tr('Starting ease'), '0.05');
    f.maxIvl = num(preset.maxIvl, tr('Maximum interval'));
    f.leechThreshold = num(preset.leechThreshold, tr('Leech threshold'));
    f.leechAction = selectButton([['suspend', tr('Suspend card')], ['tag', tr('Tag only')]], preset.leechAction);
    f.burySiblings = h('input', { type: 'checkbox', class: 'switch', checked: preset.burySiblings });
    f.newOrder = selectButton([['added', tr('Order added')], ['random', tr('Random')]], preset.newOrder);
  };
  const row = (label, el, cls = '') => h('label', { class: `field ${cls}` }, h('span', {}, label), el);
  const body = h('div', { class: 'fields opt-fields' });
  const paint = () => {
    build();
    const fsrs = () => f.scheduler.value !== 'sm2';
    const used = decks().filter((x) => (x.preset || 'preset-default') === preset.id).length;
    body.replaceChildren(
      h('p', { class: 'set-note' }, trn(used, 'Preset used by 1 deck.', 'Preset used by {0} decks.')),
      h('h3', { class: 'section-label' }, tr('Daily limits')),
      row(tr('New cards / day'), f.newPerDay), row(tr('Maximum reviews / day'), f.reviewsPerDay),
      h('h3', { class: 'section-label' }, tr('Steps')),
      row(tr('Learning steps'), f.learnSteps), row(tr('Relearning steps'), f.relearnSteps),
      h('h3', { class: 'section-label' }, tr('Scheduling')),
      row(tr('Scheduler'), f.scheduler),
      row(tr('Desired retention'), f.retention, 'only-fsrs'),
      row(tr('Graduating interval (days)'), f.graduatingIvl, 'only-sm2'),
      row(tr('Easy interval (days)'), f.easyIvl, 'only-sm2'),
      row(tr('Starting ease'), f.startEase, 'only-sm2'),
      row(tr('Maximum interval (days)'), f.maxIvl),
      h('h3', { class: 'section-label' }, tr('Lapses')),
      row(tr('Leech after (lapses)'), f.leechThreshold), row(tr('Leech action'), f.leechAction),
      h('h3', { class: 'section-label' }, tr('Burying & order')),
      row(tr('Bury related cards'), f.burySiblings), row(tr('New cards'), f.newOrder));
    const sync = () => {
      body.querySelectorAll('.only-fsrs').forEach((el) => { el.hidden = !fsrs(); });
      body.querySelectorAll('.only-sm2').forEach((el) => { el.hidden = fsrs(); });
    };
    f.scheduler.addEventListener('change', sync);
    sync();
  };
  paint();
  presetBtn.addEventListener('change', async () => {
    if (presetBtn.value === '__new') {
      const name = await askText({ title: tr('New preset'), placeholder: tr('e.g. Exams'), ok: tr('Create') });
      if (!name) { presetBtn.value = preset.id; return; }
      preset = { ...withDefaults(preset), id: uid(), name: name.trim() };
      presetBtn.setOptions([...presets().map((p) => [p.id, shownName(p.name)]), [preset.id, shownName(preset.name)], ['__new', tr('New preset…')]], preset.id);
    } else {
      preset = { ...withDefaults(presets().find((p) => p.id === presetBtn.value)), id: presetBtn.value };
    }
    paint();
  });
  const n = (el, min, max, fallback) => { const v = Number(String(el.value).replace(',', '.')); return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback; };
  const submit = (ev) => {
    ev.preventDefault();
    const learn = parseSteps(f.learnSteps.value);
    const relearn = parseSteps(f.relearnSteps.value);
    const saved = {
      ...preset, kind: 'preset',
      newPerDay: Math.round(n(f.newPerDay, 0, 9999, 20)),
      reviewsPerDay: Math.round(n(f.reviewsPerDay, 0, 99999, 200)),
      learnSteps: learn, relearnSteps: relearn,
      scheduler: f.scheduler.value,
      retention: n(f.retention, 0.7, 0.99, 0.9),
      graduatingIvl: Math.round(n(f.graduatingIvl, 1, 365, 1)),
      easyIvl: Math.round(n(f.easyIvl, 1, 365, 4)),
      startEase: n(f.startEase, 1.3, 5, 2.5),
      maxIvl: Math.round(n(f.maxIvl, 1, 36500, 36500)),
      leechThreshold: Math.round(n(f.leechThreshold, 0, 99, 8)),
      leechAction: f.leechAction.value,
      burySiblings: f.burySiblings.checked,
      newOrder: f.newOrder.value,
    };
    put(saved, { ...d, preset: saved.id === 'preset-default' ? null : saved.id });
    sheet.close();
  };
  sheet.replaceChildren(h('form', { novalidate: true, onsubmit: submit },
    h('div', { class: 'grabber' }),
    h('div', { class: 'sheet-head' },
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': tr('Cancel'), onclick: () => sheet.close() }, icon(ICONS.close)),
      h('span', { class: 'spacer' }),
      h('span', { class: 'sheet-title display' }, tr('Options')),
      h('span', { class: 'spacer' }),
      h('button', { type: 'submit', class: 'icon-btn ok', 'aria-label': tr('Save') }, icon(ICONS.check))),
    h('div', { class: 'fields' }, h('div', { class: 'field' }, h('span', {}, tr('Preset')), presetBtn)),
    body));
  sheet.showModal();
}

/* ---------- Custom study (filtered deck) ---------- */

export async function openCustomStudy(deckId) {
  const path = deckPath(deckId);
  const inDeck = `deck:"${path}"`;
  const v = await choose(tr('Custom study'), [
    ['forgot', tr('Review forgotten cards'), tr('Cards you pressed Again on lately')],
    ['ahead', tr('Review ahead'), tr('Cards due in the next few days')],
    ['new', tr('Preview new cards'), tr('New cards, beyond today’s limit')],
    ['tag', tr('Study by tag'), tr('Cards with a tag')],
    ['all', tr('All cards in this deck'), tr('Due or not')],
    ['search', tr('Custom search'), tr('Anki search, e.g. is:due prop:lapses>3')],
  ]);
  if (!v) return;
  let query = '';
  let order = 'due';
  let limit = 100;
  if (v === 'forgot') { const n = await askNum(tr('Forgotten in the last … days'), 1); if (n == null) return; query = `${inDeck} rated:${n}:1`; order = 'lapses'; }
  if (v === 'ahead') { const n = await askNum(tr('Due in the next … days'), 3); if (n == null) return; query = `${inDeck} is:review prop:due<=${n} prop:due>0`; }
  if (v === 'new') { const n = await askNum(tr('How many new cards'), 20); if (n == null) return; query = `${inDeck} is:new`; order = 'added'; limit = n; }
  if (v === 'tag') { const t = await askText({ title: tr('Tag'), placeholder: tr('e.g. verbs'), ok: tr('Study') }); if (!t) return; query = `${inDeck} tag:${t.trim().split(/\s+/)[0]}`; }
  if (v === 'all') { query = inDeck; limit = 9999; }
  if (v === 'search') { const q = await askText({ title: tr('Search'), value: `${inDeck} `, ok: tr('Study') }); if (!q) return; query = q; }
  // One custom session at a time (like Anki's "Custom Study Session").
  const old = decks().find((x) => x.filtered && x.name === 'Custom study session');
  const fd = { id: old?.id || uid(), kind: 'deck', name: 'Custom study session', parent: null, filtered: { query, order, limit } };
  put(fd);
  openDeckId = fd.id;
  rerender();
}

function askNum(title, value) {
  return askText({ title, value: String(value), ok: tr('Study'), inputmode: 'numeric' }).then((t) => {
    if (t == null) return null;
    const n = Math.round(Number(t));
    return Number.isFinite(n) && n > 0 ? n : null;
  });
}

function choose(title, options) {
  return new Promise((resolve) => {
    let layer;
    const done = (v) => { layer.close(); resolve(v); };
    layer = openLayer('ask', h('div', { class: 'ask-card' },
      h('p', { class: 'ask-title display' }, title),
      h('div', { class: 'friend-pick' }, options.map(([v, label, sub]) => h('button', {
        type: 'button', class: 'menu-item', onclick: () => done(v),
      }, h('span', { class: 'pick-name' }, label, sub ? h('small', {}, sub) : null)))),
      h('div', { class: 'ask-actions' }, h('button', { type: 'button', class: 'ask-btn', onclick: () => done(null) }, tr('Cancel')))),
    { onBackdrop: () => done(null) });
  });
}

/* ---------- Card info ---------- */

const dateFmt = (ms) => fmt({ year: 'numeric', month: 'short', day: 'numeric' }).format(new Date(ms));
export function openCardInfo(cardIn) {
  const c = getItem(cardIn.id) || cardIn;
  const n = note(c.note);
  const type = noteType(n?.type);
  const log = reviewsOf(c.id);
  const R = currentR(c);
  const today = dayOf(Date.now());
  const due = c.suspended ? tr('Suspended') : c.state === 'new' ? tr('New #{0}', c.pos || 0)
    : c.state === 'review' ? `${dateFmt(c.due)} (${dueLabel(0, Math.max(0, dayOf(c.due) - today))})` : dateFmt(c.due);
  const rows = [
    [tr('Added'), n?.added ? dateFmt(n.added) : '—'],
    [tr('First review'), log[0] ? dateFmt(log[0].at) : '—'],
    [tr('Latest review'), log.at(-1) ? dateFmt(log.at(-1).at) : '—'],
    [tr('Due|study'), due],
    [tr('Interval'), c.ivl ? dueLabel(0, c.ivl) : '—'],
    [tr('Stability'), c.S != null ? dueLabel(0, Math.max(1, Math.round(c.S))) : '—'],
    [tr('Difficulty'), c.D != null ? `${Math.round((c.D - 1) / 9 * 100)}%` : '—'],
    [tr('Retrievability'), R != null ? `${Math.round(R * 100)}%` : '—'],
    [tr('Ease'), c.ease ? `${Math.round(c.ease * 100)}%` : '—'],
    [tr('Reviews'), String(c.reps || 0)],
    [tr('Lapses'), String(c.lapses || 0)],
    [tr('Card'), `${shownName(type.name)} · ${type.cloze ? tr('Cloze {0}', c.ord + 1) : shownName(type.templates[c.ord]?.name || '')}`],
    [tr('Deck'), deckPath(c.deck)],
  ];
  let layer;
  const done = () => layer.close();
  layer = openLayer('ask', h('div', { class: 'ask-card card-info' },
    h('p', { class: 'ask-title display' }, plain(renderCard(type, n || { fields: {}, tags: [] }, c.ord).front).slice(0, 80) || tr('Card info')),
    h('dl', { class: 'info-grid' }, rows.flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])),
    log.length ? h('table', { class: 'info-log' },
      h('thead', {}, h('tr', {}, [tr('Date'), tr('Answer'), tr('Interval')].map((t) => h('th', {}, t)))),
      h('tbody', {}, log.slice().reverse().slice(0, 50).map((r) => h('tr', {},
        h('td', {}, dateFmt(r.at)),
        h('td', { class: `ans r${r.rating}` }, [tr('Again'), tr('Hard'), tr('Good'), tr('Easy')][r.rating - 1]),
        h('td', {}, r.ivl ? dueLabel(0, r.ivl) : '—'))))) : null,
    h('div', { class: 'ask-actions' }, h('button', { type: 'button', class: 'ask-btn primary', onclick: done }, tr('Close')))),
  { onBackdrop: done });
}

/** True while the review screen is open (the app leaves it alone on redraws). */
export const reviewing = () => !!session;
export const leaveStudy = () => { if (session) endSession(); openDeckId = null; };
