// Friends UI: the bell (notifications) sheet, Profile & Friends in Settings, the
// "Share" row used by the editor and the folder sheet, and the friend picker.
import { h, icon, ICONS } from './util.js';
import { ask, tell, askText, openLayer } from './ui.js';
import { inFilm } from './store.js';
import {
  socialEnabled, socialStatus, myHandle, myNickname, setNickname, friends, acceptedFriends, nameOf, notifications, markSeen,
  setHandle, addFriend, acceptFriend, removeFriend, refreshSocial, notifySocial,
} from './social.js';
import { tr, trn } from './i18n.js';

const sheet = document.getElementById('social-sheet');
sheet.addEventListener('click', (e) => { if (e.target === sheet) sheet.close(); });
sheet.addEventListener('close', () => markSeen());

/** Ask for an ID until it's valid and free (or cancelled). */
export async function chooseHandle() {
  let message = tr('3–20 letters, numbers, _ or . — friends add you with it.');
  let value = myHandle() || '';
  for (;;) {
    const text = await askText({ title: myHandle() ? tr('Change your ID') : tr('Choose your ID'), message, value, placeholder: tr('yourname'), ok: tr('Save') });
    if (text === null) return false;
    try { await setHandle(text); return true; } catch (e) { message = e.message; value = text; }
  }
}

export async function askAddFriend() {
  if (!myHandle() && !await chooseHandle()) return;
  let message = tr('Type your friend’s ID. They’ll get a request to accept.');
  let value = '';
  for (;;) {
    const text = await askText({ title: tr('Add friend'), message, value, placeholder: tr('friend_id'), ok: tr('Send') });
    if (text === null || !text.trim()) return;
    try {
      const result = await addFriend(text);
      tell(result === 'accepted' ? tr('You’re now friends.') : tr('Request sent.'));
      return;
    } catch (e) { message = e.message; value = text; }
  }
}

const removeLabel = { friend: tr('Remove friend'), sent: tr('Cancel request'), received: tr('Decline') };

async function confirmRemove(f) {
  if (f.state === 'friend' && !await ask({
    title: tr('Remove {0}?', f.name), message: tr('You’ll stop seeing each other’s shared items.'), ok: tr('Remove'), danger: true,
  })) return;
  try { await removeFriend(f.rowId); } catch (e) { tell(tr('Couldn’t update'), e.message); }
}

async function accept(rowId) {
  try { await acceptFriend(rowId); } catch (e) { tell(tr('Couldn’t accept'), e.message); }
}

/* ---------- Settings: Profile + Friends ---------- */

export function peopleSection() {
  if (!socialEnabled()) return null;
  if (socialStatus() === 'missing') {
    return h('div', {}, h('div', { class: 'set-row' }, h('span', {}, tr('Friends')), h('span', { class: 'status' }, tr('Not set up yet'))));
  }
  const handle = myHandle();
  const nick = myNickname();
  const list = friends();
  const open = localStorage.getItem('planner.friendsopen') === '1';
  // Folded, only requests waiting for an answer stay visible.
  const shown = open ? list : list.filter((f) => f.state === 'received');
  const count = list.filter((f) => f.state === 'friend').length;
  const row = (f) => h('div', { class: 'cat-row' },
    h('span', { class: 'friend-name' }, h('b', {}, f.name), f.name !== `@${f.handle}` ? h('small', {}, `@${f.handle}`) : null),
    f.state === 'sent' ? h('span', { class: 'status' }, tr('Pending')) : null,
    f.state === 'received' ? h('button', { class: 'pill', onclick: () => accept(f.rowId) }, tr('Accept')) : null,
    h('button', { class: 'icon-btn', 'aria-label': `${removeLabel[f.state]} ${f.name}`, onclick: () => confirmRemove(f) }, icon(ICONS.close)));
  return h('div', {},
    // Name = what everyone sees; ID = only for being found as a friend.
    h('div', { class: 'set-row' },
      h('span', {}, tr('Name')),
      h('button', { class: nick ? 'link-btn my-id' : 'pill', onclick: chooseNickname }, nick || tr('Add'))),
    h('div', { class: 'set-row' },
      h('span', {}, 'ID'),
      h('button', { class: handle ? 'link-btn my-handle' : 'pill', onclick: chooseHandle }, handle ? `@${handle}` : tr('Choose'))),
    h('div', { class: 'set-row' },
      h('button', {
        class: `friends-toggle${open ? ' open' : ''}`, 'aria-expanded': String(open),
        onclick: () => { localStorage.setItem('planner.friendsopen', open ? '0' : '1'); notifySocial(); },
      }, h('span', {}, tr('Friends')), count ? h('span', { class: 'friends-count' }, String(count)) : null, icon(ICONS.right)),
      h('button', { class: 'icon-btn', 'aria-label': tr('Add friend'), onclick: askAddFriend }, icon(ICONS.plus))),
    shown.length ? h('div', { class: 'cat-list friend-list' }, shown.map(row)) : null);
}

export async function chooseNickname() {
  if (!myHandle() && !await chooseHandle()) return;
  let message = tr('Your name in chats and shared projects. Friends still add you by your ID.');
  let value = myNickname();
  for (;;) {
    const text = await askText({ title: tr('Your name'), message, value, placeholder: tr('e.g. Marvin'), ok: tr('Save') });
    if (text === null) return;
    try { await setNickname(text); return; } catch (e) { message = e.message; value = text; }
  }
}

/* ---------- Bell ---------- */

export function openNotifications() {
  const draw = () => {
    const items = notifications();
    sheet.replaceChildren(h('div', { class: 'sheet-body' },
      h('div', { class: 'grabber' }),
      h('div', { class: 'sheet-head' },
        h('h3', { class: 'display' }, tr('Notifications')),
        h('span', { class: 'spacer' }),
        h('button', { type: 'button', class: 'icon-btn', 'aria-label': tr('Add friend'), onclick: askAddFriend }, icon(ICONS.people)),
        h('button', { type: 'button', class: 'icon-btn', 'aria-label': tr('Close'), onclick: () => sheet.close() }, icon(ICONS.close))),
      myHandle() ? null : h('div', { class: 'note-row' },
        h('span', {}, tr('Choose an ID so friends can add you.')),
        h('button', { class: 'pill', onclick: chooseHandle }, tr('Choose'))),
      items.length
        ? h('ul', { class: 'notes-list' }, items.map((n) => h('li', { class: 'note-row' },
          h('span', {}, n.text),
          n.kind === 'request' ? h('span', { class: 'note-actions' },
            h('button', { class: 'pill', onclick: () => accept(n.rowId) }, tr('Accept')),
            h('button', { class: 'icon-btn', 'aria-label': tr('Decline'), onclick: () => removeFriend(n.rowId).catch(() => {}) }, icon(ICONS.close))) : null)))
        : h('p', { class: 'set-note notes-empty' }, tr('Nothing new.'))));
  };
  draw();
  sheet.redraw = draw;
  if (!sheet.open) sheet.showModal();
  refreshSocial();
}

/** Keeps an open notifications sheet current (called on every social change). */
export function redrawNotifications() {
  if (sheet.open && sheet.redraw) sheet.redraw();
}

/* ---------- Sharing ---------- */

/** Multi-select card of friends. Resolves the chosen user ids, or null when cancelled. */
export function pickFriends(selected = [], {
  title = tr('Share with'), message = tr('Friends can see it and check it off. Only you can edit it.'), ok = tr('Done'), exclude = [],
} = {}) {
  return new Promise((resolve) => {
    const chosen = new Set(selected);
    let layer;
    const done = (v) => { layer.close(); resolve(v); };
    const rows = acceptedFriends().filter((f) => !exclude.includes(f.id)).map((f) => {
      const btn = h('button', {
        type: 'button', class: 'menu-item', role: 'checkbox', 'aria-checked': String(chosen.has(f.id)),
        onclick: () => {
          if (chosen.has(f.id)) chosen.delete(f.id); else chosen.add(f.id);
          btn.setAttribute('aria-checked', String(chosen.has(f.id)));
          btn.querySelector('.menu-check').replaceChildren(...(chosen.has(f.id) ? [icon(ICONS.check)] : []));
        },
      }, h('span', { class: 'menu-check' }, chosen.has(f.id) ? icon(ICONS.check) : null),
      h('span', { class: 'pick-name' }, f.name, f.name !== `@${f.handle}` ? h('small', {}, `@${f.handle}`) : null));
      return btn;
    });
    layer = openLayer('ask', h('div', { class: 'ask-card' },
      h('p', { class: 'ask-title display' }, title),
      h('p', { class: 'ask-message' }, rows.length ? message : tr('All your friends are already in.')),
      h('div', { class: 'friend-pick' }, rows),
      h('div', { class: 'ask-actions' },
        h('button', { type: 'button', class: 'ask-btn', autofocus: true, onclick: () => done(null) }, tr('Cancel')),
        h('button', { type: 'button', class: 'ask-btn primary', onclick: () => done([...chosen]) }, ok))),
    { onBackdrop: () => done(null) });
  });
}

const shareLabel = (ids) => {
  const names = ids.map((id) => nameOf(id));
  return !ids.length ? tr('Off') : ids.length === 1 ? names[0] : `${ids.length} friends`;
};

/**
 * "Share" row for the editor / folder sheet. Returns { el, value() } or null when
 * friends aren't available. Only friends still on the list are kept.
 */
export function shareField(initial = []) {
  if (!socialEnabled() || socialStatus() === 'missing' || inFilm()) return null; // film projects share via collaborators
  // Keep ids as they are until changed here, so a friend list that hasn't loaded yet
  // (offline) can't silently un-share anything; only current friends are counted.
  let ids = [...initial];
  const shown = () => { const ok = new Set(acceptedFriends().map((f) => f.id)); return ids.filter((id) => ok.has(id)); };
  const label = h('span', { class: 'select-label' }, shareLabel(shown()));
  const btn = h('button', {
    type: 'button', class: 'select-btn',
    onclick: async () => {
      if (!acceptedFriends().length) { tell(tr('No friends yet'), tr('Add friends in Settings → Friends, or with the bell on the calendar.')); return; }
      const next = await pickFriends(ids);
      if (next) { ids = next; label.textContent = shareLabel(shown()); }
    },
  }, icon(ICONS.people), label);
  return { el: h('div', { class: 'field' }, h('span', {}, tr('Share')), btn), value: () => ids };
}
