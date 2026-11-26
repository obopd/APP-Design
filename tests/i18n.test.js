// Languages (English, Korean, Japanese, Chinese, Spanish, French) and Android: every text the
// app shows has a translation in each language file; the phone's language is picked up and
// can be changed in Settings; Android's Back button closes the top thing instead of leaving.
const fs = require('fs');
const path = require('path');
const { check, wait, browser, phone, done } = require('./helpers');

const ROOT = path.join(__dirname, '..');
const LANGS = ['ko', 'ja', 'zh', 'es', 'fr'];

// Every tr('…') / trn(n, '…', '…') text in the app (needs acorn, which ships with the tools).
function appKeys() {
  let acorn;
  let walk;
  try {
    const base = path.dirname(require.resolve('playwright/package.json'));
    acorn = require(path.join(base, '..', 'acorn'));
    walk = require(path.join(base, '..', 'acorn-walk'));
  } catch { return null; }
  const keys = new Set();
  for (const f of fs.readdirSync(path.join(ROOT, 'js')).filter((x) => x.endsWith('.js') && x !== 'i18n.js')) {
    const ast = acorn.parse(fs.readFileSync(path.join(ROOT, 'js', f), 'utf8'), { ecmaVersion: 'latest', sourceType: 'module' });
    walk.simple(ast, {
      CallExpression(n) {
        if (n.callee.type !== 'Identifier') return;
        const at = n.callee.name === 'tr' ? [0] : n.callee.name === 'trn' ? [1, 2] : [];
        for (const i of at) if (n.arguments[i]?.type === 'Literal') keys.add(n.arguments[i].value);
      },
    });
  }
  // index.html's own labels, translated at start-up
  for (const m of fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').matchAll(/aria-label="([^"]+)"/g)) keys.add(m[1]);
  return keys;
}
const dictOf = (code) => {
  const src = fs.readFileSync(path.join(ROOT, 'js', 'lang', `${code}.js`), 'utf8');
  return JSON.parse(src.slice(src.indexOf('export default {') + 15, src.lastIndexOf('}') + 1).replace(/,\s*}$/, '}'));
};

(async () => {
  // ---------- Every text has a translation, with the same {0} {1} … ----------
  const keys = appKeys();
  if (keys) {
    for (const code of LANGS) {
      const d = dictOf(code);
      const missing = [...keys].filter((k) => !(k in d));
      const ph = (s) => [...s.matchAll(/\{(\d+)\}/g)].map((m) => m[1]).sort().join();
      const broken = [...keys].filter((k) => k in d && ph(k.replace(/\|[^|]*$/, '')) !== ph(d[k]));
      check(`${code}: every text the app shows is translated (${keys.size})`, !missing.length, missing.slice(0, 5).join(' / '));
      check(`${code}: placeholders kept`, !broken.length, broken.slice(0, 3).join(' / '));
    }
  }

  const b = await browser();

  // ---------- A Korean phone gets Korean ----------
  process.env.PW_LOCALE = 'ko-KR';
  const ko = await phone(b, 'a@x');
  delete process.env.PW_LOCALE;
  check('a Korean phone opens in Korean', await ko.evaluate(() => document.documentElement.lang) === 'ko'
    && await ko.getAttribute('.tab[data-view=settings]', 'aria-label') === '설정');
  check('…with Korean dates', /년|월/.test(await ko.locator('#calendar .cal-title').innerText()));
  await ko.click('.tab[data-view=settings]'); await wait(400);
  check('Settings shows a Language row (phone language by default)', /휴대폰 언어/.test(await ko.locator('.lang-btn').innerText()));
  await ko.click('.lang-btn'); await wait(200);
  check('…offering English, 한국어, 日本語, 简体中文, Español, Français',
    (await ko.$$eval('.layer .menu-item', (els) => els.map((e) => e.textContent.trim()).join('|'))).includes('English|한국어|日本語|简体中文|Español|Français'));
  await Promise.all([ko.waitForNavigation(), ko.click('.layer .menu-item:has-text("English")')]); await wait(1800);
  check('choosing English switches the app (and remembers it)', await ko.evaluate(() => document.documentElement.lang === 'en' && localStorage.getItem('planner.lang') === 'en')
    && /Settings/.test(await ko.getAttribute('.tab[data-view=settings]', 'aria-label')));
  await ko.ctx.close();

  // ---------- Other phone languages ----------
  for (const [loc, code, word] of [['ja-JP', 'ja', '設定'], ['zh-CN', 'zh', '设置'], ['es-MX', 'es', 'Ajustes'], ['fr-FR', 'fr', 'Réglages'], ['de-DE', 'en', 'Settings']]) {
    process.env.PW_LOCALE = loc;
    const p = await phone(b, 'c@x');
    delete process.env.PW_LOCALE;
    const got = await p.evaluate(() => document.documentElement.lang);
    check(`a ${loc} phone → ${code}`, got === code && await p.getAttribute('.tab[data-view=settings]', 'aria-label') === word, got);
    if (code === 'fr') {
      const plural = await p.evaluate(async () => { const i = await import('./js/i18n.js'); return [i.trn(0, '1 note', '{0} notes'), i.trn(1, '1 note', '{0} notes'), i.trn(3, '1 note', '{0} notes')].join('|'); });
      check('French plurals: 0 and 1 are singular', plural === '1 note|1 note|3 notes', plural);
    }
    await p.ctx.close();
  }

  // ---------- Android: Back goes back inside the app ----------
  process.env.PW_DEVICE = 'Pixel 7';
  const a = await phone(b, 'a@x');
  delete process.env.PW_DEVICE;
  check('Android is recognised', await a.evaluate(() => document.documentElement.classList.contains('android')));
  const inApp = () => a.evaluate(() => !document.body.classList.contains('gated') && !!document.querySelector('#view-calendar'));
  // a sheet
  await a.locator('.cal-rows button.today').click(); await wait(1200);
  await a.click('[aria-label="Add to-do"]'); await wait(500);
  check('(a sheet is open)', await a.evaluate(() => document.getElementById('editor').open));
  await a.goBack(); await wait(500);
  check('Back closes the open sheet and stays in the app', await a.evaluate(() => !document.getElementById('editor').open) && await inApp());
  // the day → the month
  check('(a day is open)', await a.locator('#view-calendar.week-mode').count() === 1);
  await a.goBack(); await wait(1200);
  check('Back from a day returns to the month', await a.evaluate(() => document.getElementById('view-calendar').classList.contains('month-mode')) && await inApp());
  // a menu card
  await a.click('.tab[data-view=settings]'); await wait(400);
  await a.click('.lang-btn'); await wait(300);
  await a.goBack(); await wait(400);
  check('Back closes a menu', await a.locator('.layer').count() === 0 && !(await a.locator('#view-settings').isHidden()));
  // another tab → the first one
  await a.goBack(); await wait(600);
  check('Back from another tab returns to the Calendar', !(await a.locator('#view-calendar').isHidden()) && await inApp());
  // the long-press menu is blocked (holding to-dos to move them)
  check('long-press doesn’t open Chrome’s menu on the app', await a.evaluate(() => {
    const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    document.querySelector('#calendar').dispatchEvent(e);
    return e.defaultPrevented;
  }));
  // Install: offered in Settings once Chrome allows it
  await a.evaluate(() => {
    const e = new Event('beforeinstallprompt');
    e.prompt = () => { window.__prompted = true; };
    e.userChoice = Promise.resolve({ outcome: 'accepted' });
    window.dispatchEvent(e);
  });
  await a.click('.tab[data-view=settings]'); await wait(400);
  const installBtn = a.locator('.set-row:has-text("App") .pill');
  check('Settings offers “Install” when Chrome can install the app', await installBtn.count() === 1);
  await installBtn.click(); await wait(300);
  check('…and tapping it opens Chrome’s install prompt', await a.evaluate(() => window.__prompted === true) && await a.locator('.set-row:has-text("App")').count() === 0);
  check('no page errors on Android', !a.errors.length, a.errors.join('; '));
  await a.ctx.close();

  // ---------- iPhone: no history entries (no Back button there) ----------
  const ip = await phone(b, 'b@x');
  const before = await ip.evaluate(() => history.length);
  await ip.locator('.cal-rows button.today').click(); await wait(1200);
  await ip.click('[aria-label="Add to-do"]'); await wait(400);
  check('iPhone: opening things adds no history', await ip.evaluate(() => history.length) === before);
  await ip.ctx.close();

  await done(b);
})();
