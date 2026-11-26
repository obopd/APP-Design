// Phone-specific behaviour.
//
// Android: the system Back button / gesture goes back inside the app (closes the top sheet or
// menu, leaves a day or chat, returns to the first tab) instead of quitting it. Each open
// thing adds a history entry; Back pops the newest and closes it. iPhones have no Back
// button, so nothing is added there.
// Android Chrome also offers "Install app" (beforeinstallprompt), shown in Settings.
export const isAndroid = /Android/i.test(navigator.userAgent);
export const isIOS = /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

if (isAndroid) {
  document.documentElement.classList.add('android');
  // Holding a to-do (to move it) or a picture shouldn't open Chrome's long-press menu.
  document.addEventListener('contextmenu', (e) => {
    if (!e.target.closest?.('input, textarea, [contenteditable="true"], .bubble')) e.preventDefault();
  });
}

// One extra history entry (a "guard") stands for everything open: Back pops it, the newest
// open thing closes, and the guard comes back while anything is still open. Closing things
// in the app doesn't touch history, except removing the guard once nothing is open. (Several
// history.back() calls in flight while new things open made Chrome step out of the app.)
const stack = []; // { close, done }
let guard = false;   // the guard entry is the current one
let leaving = false; // our own history.back() is on its way

function arm() {
  if (guard || leaving || !stack.length) return;
  history.pushState({ planner: 'back' }, '');
  guard = true;
}
function disarm() {
  if (!guard || leaving || stack.length) return;
  leaving = true;
  history.back();
}

/** Register something Back should close; returns release() for when it closes otherwise. */
export function onBack(close) {
  if (!isAndroid) return () => {};
  const entry = { close, done: false };
  stack.push(entry);
  arm();
  return () => {
    if (entry.done) return;
    entry.done = true;
    const i = stack.indexOf(entry);
    if (i >= 0) stack.splice(i, 1);
    setTimeout(disarm, 0); // (unless something else opened meanwhile)
  };
}

window.addEventListener('popstate', () => {
  guard = false;
  if (leaving) { leaving = false; arm(); return; } // our own step back (re-arm if needed)
  const entry = stack.pop();
  if (entry) { entry.done = true; entry.close(); }
  setTimeout(arm, 0);
});

// Screens that are open or not (a day, a chat, a deck…): kept in step with the app's state.
const shown = new Map(); // key → release
export function syncBack(key, open, close) {
  if (open && !shown.has(key)) {
    const release = onBack(() => { shown.delete(key); close(); });
    shown.set(key, release);
  } else if (!open && shown.has(key)) {
    const release = shown.get(key);
    shown.delete(key);
    release();
  }
}

/* ---------- Install (Android / Chrome) ---------- */

let installEvent = null;
const installListeners = new Set();
export const onInstallChange = (fn) => installListeners.add(fn);
export const canInstall = () => !!installEvent;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault(); // shown from Settings instead of Chrome's own mini bar
  installEvent = e;
  installListeners.forEach((fn) => fn());
});
window.addEventListener('appinstalled', () => { installEvent = null; installListeners.forEach((fn) => fn()); });
export async function install() {
  if (!installEvent) return false;
  const e = installEvent;
  installEvent = null;
  e.prompt();
  const { outcome } = await e.userChoice.catch(() => ({ outcome: 'dismissed' }));
  installListeners.forEach((fn) => fn());
  return outcome === 'accepted';
}
