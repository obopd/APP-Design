// Login page shown before the app (accounts are required), plus a small sheet for
// setting a new password after a reset link.
import { h, icon, ICONS } from './util.js';
import { signIn, signUp, sendPasswordReset, setNewPassword } from './cloud.js';
import { tr, trn } from './i18n.js';

const dialog = document.getElementById('account-sheet');

/** mode: 'signin' | 'signup' | 'new-password' */
export function openAccountSheet(mode = 'signin') {
  const isNewPw = mode === 'new-password';
  const email = h('input', {
    type: 'email', autocomplete: 'email', inputmode: 'email', autocapitalize: 'off', spellcheck: 'false',
    placeholder: tr('Email'), 'aria-label': tr('Email'), required: !isNewPw,
  });
  const password = h('input', {
    type: 'password', minlength: '6', placeholder: isNewPw ? tr('New password') : tr('Password'), 'aria-label': tr('Password'),
    autocomplete: mode === 'signin' ? 'current-password' : 'new-password', required: true,
  });
  const message = h('p', { class: 'account-msg', role: 'status' });
  const submitBtn = h('button', { type: 'submit', class: 'icon-btn ok', 'aria-label': tr('Continue') }, icon(ICONS.check));
  const close = () => dialog.close();
  const say = (text, kind = '') => { message.textContent = text; message.className = `account-msg ${kind}`; };

  const submit = async (ev) => {
    ev.preventDefault();
    if (!password.value || password.value.length < 6) { say(tr('Password must be at least 6 characters.'), 'error'); return; }
    if (!isNewPw && !email.value.trim()) { email.focus(); return; }
    submitBtn.disabled = true;
    say(isNewPw ? tr('Saving…') : mode === 'signup' ? tr('Creating account…') : tr('Signing in…'));
    try {
      if (isNewPw) {
        await setNewPassword(password.value);
        close();
      } else if (mode === 'signup') {
        const result = await signUp(email.value.trim(), password.value);
        if (result === 'confirm-email') say(tr('Check your email and tap the confirmation link, then come back and sign in.'), 'ok');
        else close();
      } else {
        await signIn(email.value.trim(), password.value);
        close();
      }
    } catch (e) {
      say(e.message || tr('Something went wrong. Check your connection.'), 'error');
    } finally {
      submitBtn.disabled = false;
    }
  };

  const forgot = async () => {
    if (!email.value.trim()) { say(tr('Type your email first.'), 'error'); email.focus(); return; }
    try {
      await sendPasswordReset(email.value.trim());
      say(tr('Reset link sent. Open it on this phone to set a new password.'), 'ok');
    } catch (e) {
      say(e.message, 'error');
    }
  };

  const modes = h('div', { class: 'segmented', role: 'radiogroup' },
    [['signin', tr('Sign in')], ['signup', tr('Create account')]].map(([v, label]) => h('button', {
      type: 'button', role: 'radio', 'aria-checked': String(mode === v),
      onclick: () => { if (mode !== v) openAccountSheet(v); },
    }, label)));

  dialog.replaceChildren(h('form', { novalidate: true, onsubmit: submit },
    h('div', { class: 'grabber' }),
    h('div', { class: 'sheet-head' },
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': tr('Cancel'), onclick: close }, icon(ICONS.close)),
      h('span', { class: 'spacer' }),
      isNewPw ? h('h3', { class: 'display' }, tr('New password')) : modes,
      h('span', { class: 'spacer' }),
      submitBtn),
    isNewPw ? null : h('div', { class: 'title-row' }, email),
    h('div', { class: 'title-row' }, password),
    message,
    mode === 'signin' ? h('button', { type: 'button', class: 'link-btn', onclick: forgot }, tr('Forgot password?')) : null,
    isNewPw ? null : h('p', { class: 'set-note account-note' },
      mode === 'signup'
        ? tr('Your planner is backed up to your account and syncs across devices.')
        : tr('Sign in to back up and sync your planner.')),
  ));
  if (!dialog.open) dialog.showModal();
}

dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });

/**
 * Full-screen login page (shown instead of the app while signed out).
 * mode: 'signin' | 'signup'. Rendered once per visit so typing isn't wiped by re-renders.
 */
export function renderLoginGate(root, { mode = 'signin', email: presetEmail = '', note = '' } = {}) {
  const isSignup = mode === 'signup';
  const email = h('input', {
    type: 'email', autocomplete: 'email', inputmode: 'email', autocapitalize: 'off', spellcheck: 'false',
    placeholder: tr('Email'), 'aria-label': tr('Email'), required: true, value: presetEmail,
  });
  const password = h('input', {
    type: 'password', minlength: '6', placeholder: isSignup ? tr('Password (6+ characters)') : tr('Password'), 'aria-label': tr('Password'),
    autocomplete: isSignup ? 'new-password' : 'current-password', required: true,
  });
  const message = h('p', { class: 'account-msg', role: 'status' });
  const say = (text, kind = '') => { message.textContent = text; message.className = `account-msg ${kind}`; };
  if (note) say(note, 'ok');
  const submitBtn = h('button', { type: 'submit', class: 'login-submit' }, isSignup ? tr('Create account') : tr('Sign in'));

  const submit = async (ev) => {
    ev.preventDefault();
    const addr = email.value.trim();
    if (!addr) { say(tr('Enter your email.'), 'error'); return; }
    if (password.value.length < 6) { say(tr('Password must be at least 6 characters.'), 'error'); return; }
    submitBtn.disabled = true;
    say(isSignup ? tr('Creating account…') : tr('Signing in…'));
    try {
      if (isSignup) {
        const result = await signUp(addr, password.value);
        if (result === 'confirm-email') {
          renderLoginGate(root, {
            mode: 'signin', email: addr,
            note: tr('Account created. Tap the link in the email we sent you, then sign in here.'),
          });
        }
      } else {
        await signIn(addr, password.value);
      }
      // On success the app re-renders and replaces this page.
    } catch (e) {
      say(e.message || tr('Something went wrong. Check your connection.'), 'error');
    } finally {
      submitBtn.disabled = false;
    }
  };

  const forgot = async () => {
    const addr = email.value.trim();
    if (!addr) { say(tr('Type your email first, then tap “Forgot password?”.'), 'error'); return; }
    try {
      await sendPasswordReset(addr);
      say(tr('Reset link sent. Open it, set a new password, then sign in here.'), 'ok');
    } catch (e) {
      say(e.message, 'error');
    }
  };

  root.replaceChildren(h('div', { class: 'login' },
    h('h1', { class: 'display login-title' }, 'Planner'),
    h('form', { novalidate: true, class: 'login-form', onsubmit: submit },
      h('div', { class: 'title-row' }, email),
      h('div', { class: 'title-row' }, password),
      message,
      submitBtn,
      isSignup ? null : h('button', { type: 'button', class: 'link-btn login-forgot', onclick: forgot }, tr('Forgot password?'))),
    h('button', {
      type: 'button', class: 'link-btn login-switch',
      onclick: () => renderLoginGate(root, { mode: isSignup ? 'signin' : 'signup', email: email.value.trim() }),
    }, isSignup ? tr('Have an account? Sign in') : tr('New here? Create an account')),
  ));
}
