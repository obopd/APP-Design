// Routines on chosen weekdays: Repeat → "Days of week", tap the days; it shows only on those.
const path = require('path');
const { check, wait, browser, phone, inApp, done, T } = require('./helpers');

(async () => {
  const b = await browser();
  const p = await phone(b, 'a@x');
  await p.locator('.cal-rows button.today').click(); await wait(1200);
  await p.click(`[aria-label="${T('Add to-do')}"]`); await wait(500);
  await p.fill('#editor input[type=text]', 'Gym');
  await p.fill('#editor input[type=date] >> nth=0', '2026-12-07'); // a Monday
  await p.locator('#editor input[type=date] >> nth=0').dispatchEvent('change');
  await p.click(`#editor .field:has-text("${T('Repeat')}") .select-btn`); await wait(300);
  await p.click(`.layer .menu-item:has-text("${T('Days of week')}")`); await wait(300);
  const row = p.locator('#editor .repeat-days');
  check('choosing “Days of week” shows the weekdays, the date’s day already on',
    await row.isVisible() && (await row.locator('[aria-checked=true]').count()) === 1 && await row.locator('button').nth(1).getAttribute('aria-checked') === 'true');
  await row.locator('button').nth(3).click(); await row.locator('button').nth(5).click(); // + Wed, Fri
  await p.screenshot({ path: path.join(__dirname, 'out', 'weekdays-editor.png') });
  await p.click('#editor .ok'); await wait(600);
  const r = await inApp(p, (s) => {
    const t = s.state.todos.find((x) => x.title === 'Gym');
    const days = ['2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-14', '2026-12-16'];
    return { days: t.days.join(), on: days.map((k) => s.occursOn(t, k)).join() };
  });
  check('it saves Mon, Wed, Fri', r.days === '1,3,5', r.days);
  check('…and shows only on those days, from its date on', r.on === 'false,true,false,true,false,true,true,true', r.on);
  const notOnStart = await inApp(p, (s) => s.occursOn({ date: '2026-12-08', repeat: 'days', days: [1], until: '' }, '2026-12-08'));
  check('a start date that isn’t one of the days doesn’t count', notOnStart === false);
  const until = await inApp(p, (s) => s.occursOn({ date: '2026-12-07', repeat: 'days', days: [1], until: '2026-12-10' }, '2026-12-14'));
  check('Until still ends it', until === false);
  check('no page errors', !p.errors.length, p.errors.join('; '));
  await done(b);
})();
