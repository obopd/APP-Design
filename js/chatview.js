// Chat tab UI: the list of chats and a conversation (bubbles + composer).
import { h, icon, ICONS, fmt, todayKey, dateKey } from './util.js';
import { ask, tell, askText, openLayer } from './ui.js';
import {
  chatEnabled, chatStatus, chatList, getChat, chatTitle, membersOf, messagesOf, unreadIn, myId, nameOf,
  refreshChats, pollChat, loadEarlier, sendMessage, retryMessage, deleteMessage, markRead,
  openDirect, createGroup, renameGroup, addMembers, removeMember, leaveChat, MAX_LEN,
} from './chat.js';
import { acceptedFriends, myHandle } from './social.js';
import { pickFriends, chooseHandle, askAddFriend } from './people.js';
import { filmOn, currentProject } from './film.js';
import { onLiveMessage, liveConnected } from './live.js';
import { tr, trn } from './i18n.js';
import { syncBack } from './platform.js';

let openId = null;  // the open conversation, or null for the list
let conv = null;    // { id, root, list, input } of the conversation on screen
let shown = false;
let pollTimer = 0;
const drafts = {};  // unsent text per chat

/* ---------- Polling (only while the Chat tab is on screen) ---------- */

export function chatShown(on) {
  if (on === shown) return;
  shown = on;
  clearInterval(pollTimer);
  if (!on) { document.body.classList.remove('chatting', 'chat-leaving'); return; }
  refreshChats();
  // An open chat checks every 3s (new messages only); the list every 9s. With the live
  // connection up, messages arrive at once, so these are only a safety net (15s / 45s).
  let tick = 0;
  pollTimer = setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    tick += 1;
    const every = liveConnected() ? 5 : 1;
    if (openId) { if (tick % every === 0) pollChat(openId); } else if (tick % (3 * every) === 0) refreshChats();
  }, 3000);
}

// A message was added or deleted somewhere: fetch the open chat and the list (unread badge).
let nudge = 0;
onLiveMessage((chatId) => {
  clearTimeout(nudge);
  nudge = setTimeout(() => {
    if (openId && (!chatId || chatId === openId)) pollChat(openId);
    refreshChats();
  }, 150);
});

/* ---------- Helpers ---------- */

const timeOf = (iso) => fmt({ hour: 'numeric', minute: '2-digit' }).format(new Date(iso));
function whenLabel(iso) {
  const d = new Date(iso);
  const key = dateKey(d);
  if (key === todayKey()) return timeOf(iso);
  const days = (Date.now() - d.getTime()) / 864e5;
  return days < 6 ? fmt({ weekday: 'short' }).format(d) : fmt({ month: 'short', day: 'numeric' }).format(d);
}
const dayLabel = (iso) => {
  const d = new Date(iso);
  return dateKey(d) === todayKey() ? tr('Today') : fmt({ weekday: 'short', month: 'short', day: 'numeric' }).format(d);
};

function avatar(chat, title) {
  if (chat.kind === 'group') return h('span', { class: 'chat-avatar group' }, icon(ICONS.people));
  return h('span', { class: 'chat-avatar' }, (title.replace('@', '')[0] || '?').toUpperCase());
}

/* ---------- List ---------- */

function emptyState() {
  if (chatStatus() === 'missing') return h('p', { class: 'set-note chat-empty' }, tr('Chat isn’t set up yet.'));
  if (!myHandle()) {
    return h('div', { class: 'chat-empty' },
      h('p', { class: 'set-note' }, tr('Choose an ID so friends can find you.')),
      h('button', { class: 'pill', onclick: chooseHandle }, tr('Choose ID')));
  }
  if (!acceptedFriends().length) {
    return h('div', { class: 'chat-empty' },
      h('p', { class: 'set-note' }, tr('Add a friend to start chatting.')),
      h('button', { class: 'pill', onclick: askAddFriend }, tr('Add friend')));
  }
  return h('p', { class: 'set-note chat-empty' }, tr('Tap + to start a chat.'));
}

function listView(root) {
  conv = null;
  document.body.classList.remove('chatting');
  root.replaceChildren(listPage());
}

function listPage() {
  const items = chatList();
  return h('div', { class: 'settings chat-page' },
    h('div', { class: 'page-head' },
      h('h1', { class: 'display' }, tr('Chat')),
      chatStatus() === 'missing' ? null : h('button', { class: 'icon-btn page-add', 'aria-label': tr('New chat'), onclick: newChat }, icon(ICONS.plus))),
    items.length ? h('ul', { class: 'chat-list' }, items.map(({ chat, title, last, unread }) => h('li', {},
      h('button', { class: 'chat-row', onclick: () => openChat(chat.id) },
        avatar(chat, title),
        h('span', { class: 'chat-main' },
          h('span', { class: 'chat-name' }, title, chat.kind === 'group' ? h('span', { class: 'chat-size' }, String(membersOf(chat.id).length)) : null),
          h('span', { class: 'chat-preview' }, last ? `${chat.kind === 'group' && last.sender !== myId() ? `${nameOf(last.sender)}: ` : ''}${last.body}` : tr('No messages yet'))),
        h('span', { class: 'chat-meta' },
          last ? h('span', { class: 'chat-time' }, whenLabel(last.created_at)) : null,
          unread ? h('span', { class: 'chat-unread' }, unread > 99 ? '99+' : String(unread)) : null))))) : emptyState());
}

// "+": a friend (personal chat) or a new group.
function newChat() {
  if (!myHandle()) { chooseHandle(); return; }
  const friends = acceptedFriends();
  if (!friends.length) { askAddFriend(); return; }
  let layer;
  const go = async (fn) => { layer.close(); try { await fn(); } catch (e) { tell(tr('Couldn’t start the chat'), e.message); } };
  layer = openLayer('ask', h('div', { class: 'ask-card' },
    h('p', { class: 'ask-title display' }, tr('New chat')),
    h('div', { class: 'friend-pick' },
      h('button', { type: 'button', class: 'menu-item new-group', onclick: () => go(startGroup) },
        h('span', { class: 'menu-check' }, icon(ICONS.people)), h('span', {}, tr('New group'))),
      friends.map((f) => h('button', { type: 'button', class: 'menu-item', onclick: () => go(async () => openChat(await openDirect(f.id))) },
        h('span', { class: 'menu-check' }), h('span', { class: 'pick-name' }, f.name, f.name !== `@${f.handle}` ? h('small', {}, `@${f.handle}`) : null)))),
    h('div', { class: 'ask-actions' },
      h('button', { type: 'button', class: 'ask-btn', autofocus: true, onclick: () => layer.close() }, tr('Cancel')))),
  { onBackdrop: () => layer.close() });
}

async function startGroup() {
  const ids = await pickFriends([], { title: tr('New group'), message: tr('Choose who’s in it.'), ok: tr('Next') });
  if (!ids || !ids.length) return;
  const name = await askText({ title: tr('Group name'), placeholder: tr('e.g. Film crew'), ok: tr('Create') });
  if (name === null) return;
  openChat(await createGroup(name, ids));
}

/* ---------- Conversation ---------- */

// Opening from the list slides the chat in over it; leaving slides it back out.
let slideFrom = null; // the list page on screen when a chat is opened (slides under it)
export function openChat(id) {
  const listOnScreen = !openId && rootEl?.querySelector(':scope > .chat-page');
  openId = id;
  slideFrom = listOnScreen || null;
  rerender();
  slideFrom = null;
}

function closeChat() {
  if (conv && !conv.fixed && rootEl?.contains(conv.root)) { slideOut(rootEl, conv.root); return; }
  openId = null;
  rerender();
}

/* ---------- Push / pop motion (shared by tap, back button and swipe) ---------- */
const PUSH_MS = 420;
const PUSH_EASE = `transform ${PUSH_MS}ms cubic-bezier(.32, .72, 0, 1)`; // iOS-like: quick start, long soft finish

function underLayer(root, page) {
  const under = h('div', { class: 'chat-under', 'aria-hidden': 'true' }, page);
  root.prepend(under);
  return under;
}

function slideIn(root, page, listPageEl) {
  const under = underLayer(root, listPageEl);
  under.style.setProperty('--dim', '0');
  page.classList.add('swiping');
  page.style.transition = 'none';
  page.style.transform = 'translateX(100%)';
  void page.offsetWidth;
  requestAnimationFrame(() => {
    page.style.transition = PUSH_EASE;
    page.style.transform = 'translateX(0)';
    under.style.setProperty('--dim', '1');
  });
  setTimeout(() => {
    under.remove();
    page.classList.remove('swiping');
    page.style.transition = page.style.transform = '';
  }, PUSH_MS + 30);
}

// Slide the open chat off to the right and land on the chat list. `under` is reused
// when a swipe already put the list underneath.
let leaving = false; // a slide-out is running: hold redraws until it lands
function slideOut(root, page, under = null, fromPx = 0) {
  leaving = true;
  document.activeElement?.blur?.();
  if (!under) {
    under = underLayer(root, listPage());
    under.style.setProperty('--dim', '1');
    page.classList.add('swiping');
    page.style.transition = 'none';
    page.style.transform = `translateX(${fromPx}px)`;
    void page.offsetWidth;
  }
  document.body.classList.add('chat-leaving'); // the dock fades back in during the slide
  requestAnimationFrame(() => {
    page.style.transition = PUSH_EASE;
    page.style.transform = 'translateX(100%)';
    under.style.setProperty('--dim', '0');
  });
  setTimeout(() => {
    const list = under.firstChild; // keep the list that's already on screen (no redraw flash)
    leaving = false;
    document.body.classList.remove('chatting', 'chat-leaving');
    openId = null;
    conv = null;
    if (list) root.replaceChildren(list); else rerender();
    refreshChats();
  }, PUSH_MS + 30);
}

let rootEl = null;
const rerender = () => { if (rootEl) renderChat(rootEl); };

function bubbles(id) {
  const me = myId();
  const group = getChat(id)?.kind === 'group';
  const list = messagesOf(id);
  const out = [];
  let prevDay = null;
  list.forEach((m, i) => {
    const day = dateKey(new Date(m.created_at));
    if (day !== prevDay) { out.push(h('li', { class: 'msg-day' }, dayLabel(m.created_at))); prevDay = day; }
    const mine = m.sender === me;
    const prev = list[i - 1];
    const next = list[i + 1];
    const firstOfRun = !prev || prev.sender !== m.sender || dateKey(new Date(prev.created_at)) !== day;
    const lastOfRun = !next || next.sender !== m.sender || (new Date(next.created_at) - new Date(m.created_at)) > 5 * 60e3;
    const bubble = h('div', { class: 'bubble' }, m.body);
    holdToDelete(bubble, id, m, mine);
    out.push(h('li', { class: `msg${mine ? ' mine' : ''}${m.pending ? ' pending' : ''}${m.failed ? ' failed' : ''}` },
      group && !mine && firstOfRun ? h('span', { class: 'msg-from' }, nameOf(m.sender)) : null,
      bubble,
      m.failed ? h('button', { class: 'msg-retry', onclick: () => retryMessage(id, m) }, tr('Not sent · Retry'))
        : lastOfRun ? h('span', { class: 'msg-time' }, m.pending ? tr('Sending…') : timeOf(m.created_at)) : null));
  });
  return out;
}

// Press and hold one of my messages to delete it.
function holdToDelete(el, chatId, m, mine) {
  if (!mine) return;
  let timer = 0;
  const cancel = () => clearTimeout(timer);
  el.addEventListener('pointerdown', () => {
    timer = setTimeout(async () => {
      if (await ask({ title: tr('Delete this message?'), message: tr('It’s removed for everyone in the chat.'), ok: tr('Delete'), danger: true })) {
        deleteMessage(chatId, m).catch((e) => tell(tr('Couldn’t delete'), e.message));
      }
    }, 500);
  });
  ['pointerup', 'pointerleave', 'pointercancel', 'pointermove'].forEach((t) => el.addEventListener(t, cancel));
  el.addEventListener('contextmenu', (e) => e.preventDefault());
}

// fixed: film mode's single project chat (no back button; the dock stays).
function convView(root, id, fixed = false) {
  const chat = getChat(id);
  if (!chat) { openId = null; listView(root); return; }
  document.body.classList.toggle('chatting', !fixed);
  const title = chatTitle(chat);

  if (conv?.id === id && conv.fixed === fixed && root.contains(conv.root)) {
    // Same chat: refresh the title and messages only, so typing isn't interrupted.
    conv.titleEl.textContent = title;
    const nearBottom = conv.list.scrollHeight - conv.list.scrollTop - conv.list.clientHeight < 80;
    conv.items.replaceChildren(...bubbles(id));
    if (nearBottom) conv.list.scrollTop = conv.list.scrollHeight;
    if (shown && document.visibilityState === 'visible') markRead(id);
    return;
  }

  const input = h('textarea', {
    class: 'composer-input', rows: '1', maxlength: String(MAX_LEN), placeholder: tr('Message'), 'aria-label': tr('Message'), enterkeyhint: 'enter',
  });
  input.value = drafts[id] || '';
  const sendBtn = h('button', { class: 'composer-send', 'aria-label': tr('Send'), disabled: !input.value.trim() }, icon(ICONS.send));
  const grow = () => { input.style.height = 'auto'; input.style.height = `${Math.min(input.scrollHeight, 120)}px`; };
  input.addEventListener('input', () => { drafts[id] = input.value; sendBtn.disabled = !input.value.trim(); grow(); });
  const send = () => {
    const text = input.value;
    if (!text.trim()) return;
    input.value = ''; drafts[id] = ''; sendBtn.disabled = true; grow();
    sendMessage(id, text).then(() => { conv.list.scrollTop = conv.list.scrollHeight; });
    conv.list.scrollTop = conv.list.scrollHeight;
  };
  // Sending keeps the keyboard up: on a touch, the tap is handled here and its default
  // (which would take focus from the message box and fold the keyboard) is cancelled.
  sendBtn.addEventListener('touchend', (e) => {
    if (sendBtn.disabled) return;
    e.preventDefault();
    send();
    input.focus();
  });
  sendBtn.addEventListener('mousedown', (e) => e.preventDefault());
  sendBtn.addEventListener('click', send);
  // On a computer (mouse / trackpad), Enter sends and Shift+Enter makes a new line.
  // Phones keep Enter as a new line.
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing || !matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    e.preventDefault();
    send();
  });

  const items = h('ul', { class: 'msgs' });
  const earlier = h('button', {
    class: 'link-btn msg-earlier',
    onclick: async () => {
      const before = list.scrollHeight;
      const n = await loadEarlier(id).catch(() => 0);
      if (!n) earlier.hidden = true;
      list.scrollTop = list.scrollHeight - before;
    },
  }, tr('Earlier messages'));
  earlier.hidden = messagesOf(id).length < 50;
  const list = h('div', { class: 'msg-scroll' }, earlier, items);
  // Swipe down on the messages to fold the keyboard (it otherwise stays up).
  let dragY = null;
  list.addEventListener('touchstart', (e) => { dragY = e.touches[0].clientY; }, { passive: true });
  list.addEventListener('touchmove', (e) => {
    if (dragY !== null && e.touches[0].clientY - dragY > 40 && document.activeElement === input) { input.blur(); dragY = null; }
  }, { passive: true });
  const titleEl = h('span', { class: 'conv-title display' }, title);
  const convRoot = h('div', { class: 'conv' },
    h('div', { class: 'conv-head' },
      fixed ? h('span') : h('button', { class: 'icon-btn', 'aria-label': tr('Back to chats'), onclick: closeChat }, icon(ICONS.left)),
      titleEl,
      h('button', { class: 'icon-btn', 'aria-label': tr('Chat info'), onclick: () => chatInfo(id) }, icon(chat.kind === 'group' ? ICONS.people : ICONS.more))),
    list,
    h('div', { class: 'composer' }, input, sendBtn));
  root.replaceChildren(convRoot);
  conv = { id, root: convRoot, list, items, input, titleEl, fixed };
  if (!fixed) swipeBack(root, convRoot);
  if (!fixed && slideFrom) slideIn(root, convRoot, slideFrom);
  items.replaceChildren(...bubbles(id));
  grow();
  requestAnimationFrame(() => { list.scrollTop = list.scrollHeight; });
  markRead(id);
  pollChat(id);
}

/* ---------- Swipe right to go back (like Instagram) ----------
   The chat follows the finger with the chat list showing underneath (dimmed a little,
   brightening as the chat slides away). Let go past a third of the width, or flick,
   and it slides off to the list; otherwise it springs back. Only transform/opacity move. */
function swipeBack(root, page) {
  let start = null;   // { x, y, t }
  let dragging = false;
  let under = null;
  const width = () => root.clientWidth || window.innerWidth;
  const place = (dx) => {
    page.style.transform = `translateX(${dx}px)`;
    if (under) under.style.setProperty('--dim', String(Math.max(0, 1 - dx / width())));
  };
  const cleanup = () => {
    page.classList.remove('swiping');
    page.style.transition = page.style.transform = '';
    under?.remove();
    under = null;
  };

  page.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1 || e.target.closest('.composer')) { start = null; return; }
    start = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: performance.now() };
    dragging = false;
  }, { passive: true });

  page.addEventListener('touchmove', (e) => {
    if (!start) return;
    const dx = e.touches[0].clientX - start.x;
    const dy = e.touches[0].clientY - start.y;
    if (!dragging) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { start = null; return; } // scrolling
      if (dx < 12 || dx < Math.abs(dy) * 1.5) return;
      dragging = true;
      document.activeElement?.blur?.(); // a keyboard would fight the slide
      under = underLayer(root, listPage());
      under.classList.add('dragging');
      page.classList.add('swiping');
      page.style.transition = 'none';
    }
    e.preventDefault();
    place(Math.max(0, dx));
  }, { passive: false });

  const end = (e) => {
    if (!start || !dragging) { start = null; return; }
    const dx = Math.max(0, (e.changedTouches[0]?.clientX ?? start.x) - start.x);
    const speed = dx / Math.max(1, performance.now() - start.t); // px per ms
    start = null;
    dragging = false;
    under?.classList.remove('dragging');
    if (dx > width() / 3 || speed > 0.5) {
      const u = under;
      under = null;
      slideOut(root, page, u);
    } else {
      page.style.transition = PUSH_EASE;
      place(0);
      setTimeout(cleanup, PUSH_MS);
    }
  };
  page.addEventListener('touchend', end);
  page.addEventListener('touchcancel', end);
}

/* ---------- Chat info (members, rename, add, leave) ---------- */

function chatInfo(id) {
  const chat = getChat(id);
  if (!chat) return;
  const me = myId();
  const group = chat.kind === 'group';
  const mineGroup = group && chat.created_by === me;
  let layer;
  const run = (fn) => async () => { layer.close(); try { await fn(); } catch (e) { tell(tr('Couldn’t update'), e.message); } };
  const members = membersOf(id);
  layer = openLayer('ask', h('div', { class: 'ask-card' },
    h('p', { class: 'ask-title display' }, chatTitle(chat)),
    group ? h('div', { class: 'friend-pick' },
      members.map((u) => h('div', { class: 'menu-item member-row' },
        h('span', { class: 'member-name' }, u === me ? `${nameOf(u)} (you)` : nameOf(u)),
        mineGroup && u !== me ? h('button', {
          class: 'icon-btn', 'aria-label': tr('Remove {0}', nameOf(u)),
          onclick: run(async () => { if (await ask({ title: tr('Remove {0}?', nameOf(u)), ok: tr('Remove'), danger: true })) await removeMember(id, u); }),
        }, icon(ICONS.close)) : null))) : null,
    h('div', { class: 'info-actions' },
      group ? h('button', { type: 'button', class: 'pill', onclick: run(async () => {
        const name = await askText({ title: tr('Rename group'), value: chat.name || '', ok: tr('Save') });
        if (name) await renameGroup(id, name);
      }) }, tr('Rename')) : null,
      group ? h('button', { type: 'button', class: 'pill', onclick: run(async () => {
        const ids = await pickFriends([], { title: tr('Add people'), message: tr('Friends to add to this group.'), ok: tr('Add'), exclude: members });
        if (ids?.length) await addMembers(id, ids);
      }) }, tr('Add people')) : null),
    h('div', { class: 'ask-actions' },
      h('button', { type: 'button', class: 'ask-btn', autofocus: true, onclick: () => layer.close() }, tr('Close')),
      h('button', { type: 'button', class: 'ask-btn primary danger', onclick: run(async () => {
        const ok = await ask(group
          ? { title: tr('Leave this group?'), message: tr('You’ll stop getting its messages.'), ok: tr('Leave'), danger: true }
          : { title: tr('Remove this chat?'), message: tr('It’s removed from your list. Your friend keeps their copy.'), ok: tr('Remove'), danger: true });
        if (!ok) return;
        await leaveChat(id);
        closeChat();
      }) }, group ? tr('Leave') : tr('Remove')))),
  { onBackdrop: () => layer.close() });
}

/* ---------- Entry ---------- */

export function renderChat(root) {
  rootEl = root;
  if (leaving) return;
  if (!chatEnabled()) {
    document.body.classList.remove('chatting');
    root.replaceChildren(h('div', { class: 'settings chat-page' }, h('h1', { class: 'display' }, tr('Chat')),
      h('p', { class: 'set-note chat-empty' }, tr('Sign in to chat with friends.'))));
    return;
  }
  if (filmOn()) { filmChat(root); return; }
  if (filmChatShown) { filmChatShown = false; openId = null; } // back from film mode: the list
  syncBack('chat', !!openId, () => closeChat()); // Android Back = back to the list
  if (openId) convView(root, openId);
  else listView(root);
}

// Film mode: the Chat tab is the project's one group chat.
let filmChatShown = false;
let fetchedFor = null;
function filmChat(root) {
  const p = currentProject();
  const note = (text) => {
    document.body.classList.remove('chatting');
    conv = null;
    root.replaceChildren(h('div', { class: 'settings chat-page' }, h('h1', { class: 'display' }, tr('Chat')), h('p', { class: 'set-note chat-empty' }, text)));
  };
  if (!p) { note(tr('Choose or create a project: tap the slate on the Calendar.')); return; }
  if (!p.chat_id) { note(tr('This project has no chat (Chat isn’t set up).')); return; }
  if (!getChat(p.chat_id)) {
    if (fetchedFor !== p.chat_id) { fetchedFor = p.chat_id; refreshChats(); }
    note(chatStatus() === 'missing' ? tr('Chat isn’t set up yet.') : tr('Loading the project chat…'));
    return;
  }
  filmChatShown = true;
  openId = p.chat_id;
  convView(root, p.chat_id, true);
}

export const inConversation = () => !!openId;
export { unreadIn };
