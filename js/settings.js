// Settings tab: appearance (light/dark, accent color), folders, alerts and backup.
import { h, icon, ICONS, fmt } from './util.js';
import { state, save, replaceAll, categoryTree, deleteCategory } from './store.js';
import { openFolderSheet } from './folders.js';
import { ask, tell, pick, selectButton } from './ui.js';
import { isConfigured, currentUser, syncStatus, syncNow, signOut, deleteAccount, hasUnsyncedChanges, api } from './cloud.js';
import { notificationsSupported, requestNotifications } from './reminders.js';
import { pushSupported, pushActive, pushStatus, enablePush, pushSignOut } from './push.js';
import { peopleSection } from './people.js';
import { tr, trn, LANGS, langSetting, setLang } from './i18n.js';
import { isAndroid, canInstall, install, onInstallChange } from './platform.js';

const media = matchMedia('(prefers-color-scheme: dark)');

export const ACCENTS = [
  ['mono', tr('Black & white')],
  ['blue', tr('Blue')],
  ['red', tr('Red')],
  ['green', tr('Green')],
  ['orange', tr('Orange')],
  ['purple', tr('Purple')],
];
const SWATCH = { blue: '#2563eb', red: '#e11d48', green: '#16a34a', orange: '#ea580c', purple: '#7c3aed' };

export function applyTheme() {
  const { theme, accent } = state.settings;
  const dark = theme === 'dark' || (theme === 'auto' && media.matches);
  const root = document.documentElement;
  root.dataset.theme = dark ? 'dark' : 'light';
  root.dataset.accent = accent;
  // The page's own background (film mode has a warmer one).
  document.querySelector('meta[name="theme-color"]').content = getComputedStyle(root).getPropertyValue('--bg').trim() || (dark ? '#000000' : '#ffffff');
}
media.addEventListener('change', applyTheme);

function alertsControl(rerender) {
  if (!notificationsSupported()) return h('span', { class: 'status' }, tr('Add to Home Screen'));
  // Granted but this phone isn't subscribed for push yet (e.g. turned on before push existed).
  if (Notification.permission === 'granted' && (pushActive() || !pushSupported())) return h('span', { class: 'status' }, tr('On'));
  if (Notification.permission === 'denied') return h('span', { class: 'status' }, isAndroid ? tr('Off in Android settings') : tr('Off in iPhone Settings'));
  if (pushSupported()) {
    return h('button', { class: 'pill', onclick: async () => {
      await enablePush().catch(() => {});
      await requestNotifications();
      if (Notification.permission === 'granted' && !pushActive()) {
        tell(tr('Alerts work while the app is open'), pushStatus() === 'missing'
          ? tr('Notifications with the app closed need the push setup step in Supabase.')
          : tr('This phone couldn’t sign up for notifications with the app closed. Try again later.'));
      }
      rerender();
    } }, tr('Turn on'));
  }
  return h('button', { class: 'pill', onclick: async () => { await requestNotifications(); rerender(); } }, tr('Turn on'));
}

// Weekly copies kept in the account (supabase/maintenance.sql): pick one to restore.
async function accountBackups(e) {
  const anchor = e.currentTarget;
  let list;
  try {
    list = await api('/rest/v1/planner_backups?select=id,taken_at&order=taken_at.desc', { auth: true });
  } catch (err) {
    tell(tr('Couldn’t load backups'), err.status === 404 || err.code === 'PGRST205' ? tr('The backup setup step hasn’t been run in Supabase yet.') : err.message);
    return;
  }
  if (!list.length) { tell(tr('No backups yet'), tr('A copy of your planner is saved to your account once a week. The first one appears within a day.')); return; }
  const day = fmt({ month: 'short', day: 'numeric', year: 'numeric' });
  const id = await pick(anchor, list.map((b) => [String(b.id), day.format(new Date(b.taken_at))]));
  if (!id) return;
  const label = day.format(new Date(list.find((b) => String(b.id) === id).taken_at));
  if (!await ask({ title: tr('Restore {0}?', label), message: tr('Your planner goes back to how it was then, on all your devices.'), ok: tr('Restore'), danger: true })) return;
  try {
    const [row] = await api(`/rest/v1/planner_backups?select=data&id=eq.${id}`, { auth: true });
    replaceAll(row.data);
    applyTheme();
    tell(tr('Restored'), tr('Your planner is back to {0}.', label));
  } catch (err) {
    tell(tr('Couldn’t restore'), err.message);
  }
}

function exportBackup() {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const a = h('a', { href: URL.createObjectURL(blob), download: `planner-${new Date().toISOString().slice(0, 10)}.json` });
  document.body.append(a);
  a.click();
  a.remove();
}

function importBackup() {
  const input = h('input', { type: 'file', accept: 'application/json,.json' });
  input.addEventListener('change', async () => {
    try {
      const data = JSON.parse(await input.files[0].text());
      if (!await ask({ title: tr('Restore this backup?'), message: tr('It replaces everything currently in your planner.'), ok: tr('Restore'), danger: true })) return;
      replaceAll(data);
      applyTheme();
    } catch {
      tell(tr('That file isn’t a Planner backup.'));
    }
  });
  input.click();
}

function syncLabel() {
  const { state: st, at, error } = syncStatus();
  if (st === 'syncing') return tr('Syncing…');
  if (st === 'offline') return tr('Offline · will sync later');
  if (st === 'error') return tr('Sync failed · {0}', error);
  if (!at) return tr('Signed in');
  const mins = Math.round((Date.now() - at) / 60000);
  return tr('Synced {0}', mins < 1 ? tr('just now') : mins < 60 ? tr('{0} min ago', mins) : tr('{0} h ago', Math.round(mins / 60)));
}

// Sign out: save to the account first; the planner is then cleared from this phone.
async function confirmSignOut() {
  await syncNow();
  const ok = hasUnsyncedChanges()
    ? await ask({
      title: tr('Sign out anyway?'),
      message: tr('Some changes haven’t reached your account yet (no connection). They’ll be lost if you sign out now.'),
      ok: tr('Sign out'), danger: true,
    })
    : await ask({
      title: tr('Sign out?'),
      message: tr('Your planner is saved in your account and leaves this phone until you sign in again.'),
      ok: tr('Sign out'),
    });
  if (!ok) return;
  await pushSignOut();
  await signOut();
}

async function confirmDeleteAccount() {
  const ok = await ask({
    title: tr('Delete your account?'),
    message: tr('Everything in it is deleted for good: planner, chats, film projects you own, decks and pictures. This can’t be undone.'),
    ok: tr('Delete account'), danger: true,
  });
  if (!ok) return;
  try {
    await pushSignOut();
    await deleteAccount();
  } catch (e) {
    tell(tr('Couldn’t delete the account'), e.message);
  }
}

// Account: email/password login (required when accounts are set up) that backs up and syncs.
function accountSection() {
  const user = currentUser();
  if (!isConfigured() || !user) {
    return h('div', {}, h('div', { class: 'set-row' }, h('span', {}, tr('Account')), h('span', { class: 'status' }, tr('Not set up yet'))));
  }
  return h('div', {},
    h('div', { class: 'set-row' },
      h('span', { class: 'account-email' }, user.email),
      h('button', { class: 'pill', onclick: confirmSignOut }, tr('Sign out'))),
    h('button', { class: `sync-line ${syncStatus().state}`, onclick: () => syncNow() }, syncLabel()),
    h('button', { class: 'delete-account', onclick: confirmDeleteAccount }, tr('Delete account')));
}

function foldersSection() {
  const rows = categoryTree().map(({ cat, depth }) => h('div', { class: 'cat-row', style: `padding-left:${depth * 16}px` },
    h('span', { class: 'cat-dot', style: cat.color ? `background:${cat.color}` : null }),
    h('button', { class: 'cat-name', 'aria-label': tr('Edit {0}', cat.name), onclick: () => openFolderSheet({ cat }) }, cat.name),
    h('button', { class: 'icon-btn', 'aria-label': tr('Add folder inside {0}', cat.name), onclick: () => openFolderSheet({ parent: cat.id }) }, icon(ICONS.plus)),
    h('button', {
      class: 'icon-btn', 'aria-label': tr('Delete {0}', cat.name),
      onclick: async () => {
        if (await ask({ title: tr('Delete folder “{0}”?', cat.name), message: tr('Its to-dos move up a level.'), ok: tr('Delete'), danger: true })) deleteCategory(cat.id);
      },
    }, icon(ICONS.trash))));

  // New folders are made from the calendar (folder icon next to each section's +).
  if (!rows.length) return null;
  return h('div', {},
    h('div', { class: 'set-row' }, h('span', {}, tr('Folders'))),
    h('div', { class: 'cat-list' }, rows));
}

let shownSettings = null;
onInstallChange(() => shownSettings?.()); // "Install" appears once Chrome offers it

// The app's language (this phone only); changing it reloads the app in that language.
function language() {
  const btn = selectButton([['auto', tr('Phone language')], ...LANGS], langSetting());
  btn.classList.add('lang-btn');
  btn.addEventListener('change', () => setLang(btn.value));
  return btn;
}

export function renderSettings(root) {
  const rerender = () => renderSettings(root);
  shownSettings = rerender;
  const set = (k, v) => { state.settings[k] = v; save({ personal: true }); applyTheme(); rerender(); };

  const theme = h('div', { class: 'segmented', role: 'radiogroup', 'aria-label': tr('Theme|appearance') },
    [['auto', tr('Auto')], ['light', tr('Light')], ['dark', tr('Dark')]].map(([v, label]) => h('button', {
      role: 'radio', 'aria-checked': String(state.settings.theme === v), onclick: () => set('theme', v),
    }, label)));

  const swatches = h('div', { class: 'swatches', role: 'radiogroup', 'aria-label': tr('Color') },
    ACCENTS.map(([v, label]) => h('button', {
      role: 'radio', class: `swatch ${v}`, 'aria-label': label,
      'aria-checked': String(state.settings.accent === v),
      style: SWATCH[v] ? `background:${SWATCH[v]}` : null,
      onclick: () => set('accent', v),
    })));

  root.replaceChildren(h('div', { class: 'settings' },
    h('h1', { class: 'display' }, tr('Settings')),
    accountSection(),
    peopleSection(),
    h('div', {},
      h('div', { class: 'set-row' }, h('span', {}, tr('Theme|appearance')), theme),
      h('div', { class: 'set-row' }, h('span', {}, tr('Color')), swatches),
      h('div', { class: 'set-row' }, h('span', {}, tr('Language')), language()),
      canInstall() ? h('div', { class: 'set-row' }, h('span', {}, tr('App')),
        h('button', { class: 'pill', onclick: async () => { await install(); rerender(); } }, tr('Install'))) : null),
    foldersSection(),
    h('div', {},
      h('div', { class: 'set-row' }, h('span', {}, tr('Alerts')), alertsControl(rerender))),
    h('p', { class: 'set-note' }, pushActive() ? tr('Also when the app is closed.') : tr('Works while the app is open or recently used.')),
    h('div', {},
      h('div', { class: 'set-row' }, h('span', {}, tr('Backup')),
        h('span', { class: 'swatches' },
          h('button', { class: 'pill', onclick: exportBackup }, tr('Export')),
          h('button', { class: 'pill', onclick: importBackup }, tr('Restore')))),
      currentUser() ? h('div', { class: 'set-row' }, h('span', {}, tr('Weekly copies')),
        h('button', { class: 'pill', onclick: accountBackups }, tr('Restore…'))) : null),
  ));
}
