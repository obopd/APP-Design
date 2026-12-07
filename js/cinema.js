// The moment of switching modes (Planner · Film · Study): a dissolve. The page eases back and
// fades; in the empty moment the new mode's logo tile fades in (the slate softly claps going
// into film; the calendar logo comes back going out), then the new mode fades in from slightly
// closer. Only transform / opacity animate; the mode switches while the page is invisible.
// Reduced motion: no effect.
import { h } from './util.js';

const TOTAL = 1400;
const AT = 560;

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let playing = null;

// A copy of a logo tile from #brand: 'slate' (film), 'study' (cards) or 'cal' (planner).
function markTile(kind) {
  const src = document.querySelector(`#brand .brand-${kind}`) || document.querySelector('#brand .brand-cal');
  const art = src.cloneNode(true);
  art.setAttribute('class', 'fx-mark-art');
  art.querySelector('.slate-arm')?.setAttribute('class', 'fx-mark-arm');
  return h('div', { class: 'fx-mark-tile' }, art);
}

/** Plays the dissolve and calls switchMode() at its covered moment; resolves when done. */
export function playFilmSwitch(entering, switchMode, mark = entering ? 'slate' : 'cal') {
  if (reduced.matches || playing) { switchMode(); return Promise.resolve(); }
  const dir = entering ? 'in' : 'out';
  const el = h('div', { class: `fx fx-mark fx-${dir}`, 'aria-hidden': 'true' }, markTile(mark));
  document.body.append(el);
  document.body.classList.add('fx-on', 'fx-page', 'fx-dissolve', `fx-${dir}`);
  playing = new Promise((resolve) => {
    // Second half: its own class, so a view that only appears at the switch (another mode's
    // tab) starts fading in from invisible instead of replaying the fade-out from the start.
    setTimeout(() => { document.body.classList.add('fx-after'); switchMode(); }, AT);
    setTimeout(() => {
      el.remove();
      // The new tab's own fade-in (.view-enter) was waiting under this one; it would start
      // now and flash the page a second time.
      document.querySelectorAll('.view.view-enter').forEach((v) => v.classList.remove('view-enter'));
      document.body.classList.remove('fx-on', 'fx-page', 'fx-after', 'fx-dissolve', `fx-${dir}`);
      playing = null;
      resolve();
    }, TOTAL);
  });
  return playing;
}
