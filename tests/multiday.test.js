// Events over several days: set in the editor (Starts / Ends), drawn on the month as a band
// across the days (overlapping ones as thin lines), shown on each day in the day view
// (first day from its start time, middle days all day, last day until its end), one alert.
const path = require('path');
const { check, wait, browser, phone, inApp, done } = require('./helpers');

const key = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).toLocaleDateString('sv');
const shift = (k, n) => { const d = new Date(`${k}T12:00`); d.setDate(d.getDate() + n); return key(d); };

(async () => {
  const b = await browser();
  const p = await phone(b, 'a@x');
  // A Wednesday in the middle of this month, so a 3-day trip stays in one week row.
  const now = new Date();
  const mid = new Date(now.getFullYear(), now.getMonth(), 15);
  while (mid.getDay() !== 3) mid.setDate(mid.getDate() + 1);
  const wed = key(mid);

  // Editor: Starts / Ends
  const dayBtn = (k) => p.locator('.cal-rows button.day').nth(new Date(`${k}T12:00`).getDate() + new Date(`${k.slice(0, 8)}01T12:00`).getDay() - 1);
  await dayBtn(wed).click(); await wait(1200);
  await p.click('.timeline .hour >> nth=10'); await wait(500);
  check('a new event has Starts and Ends dates', await p.locator('#editor .field:has-text("Starts") input[type=date]').count() === 1
    && await p.locator('#editor .field:has-text("Ends") input[type=date]').inputValue() === wed);
  await p.fill('#editor input[type=text]', 'Busan trip');
  await p.fill('#editor .field:has-text("Ends") input[type=date]', shift(wed, 2));
  await p.click('#editor .ok'); await wait(600);
  const ev = await inApp(p, (s) => s.state.events.find((e) => e.title === 'Busan trip'));
  check('saving keeps the last day (endDate)', ev && ev.date === wed && ev.endDate === shift(wed, 2) && ev.start === '10:00', JSON.stringify(ev));

  // Day view: first day timed from 10:00 →, middle day all day "Day 2 of 3", last day → until end
  check('first day: from its start time', /10:00\s*→|10\s*AM\s*→/.test(await p.locator('.timeline .event:has-text("Busan trip") small').innerText()));
  await dayBtn(shift(wed, 1)).click(); await wait(900);
  check('middle day: all day, “Day 2 of 3”', /Day 2 of 3/.test(await p.locator('.allday .event:has-text("Busan trip")').innerText()));
  await dayBtn(shift(wed, 2)).click(); await wait(900);
  check('last day: until its end time', /→\s*(11:00|11\s*AM)/.test(await p.locator('.timeline .event:has-text("Busan trip") small').innerText()));
  await dayBtn(shift(wed, 3)).click(); await wait(900);
  check('…and not the day after', await p.locator('.event:has-text("Busan trip")').count() === 0);
  await p.click('#calendar .cal-title'); await wait(1000);

  // Month: one band across the three days, no dot for it
  const band = await p.evaluate(() => {
    const b = document.querySelector('.span-band');
    if (!b) return null;
    const r = b.getBoundingClientRect();
    const cell = document.querySelector('.cal-rows .day').getBoundingClientRect();
    return { w: r.width / cell.width, starts: b.classList.contains('starts'), ends: b.classList.contains('ends') };
  });
  check('the month shows a band across the 3 days, rounded at both ends', band && band.w > 2.8 && band.w < 3.05 && band.starts && band.ends, JSON.stringify(band));

  // Overlap: a second trip over the same days gets its own lane (a line under the dates)
  await inApp(p, (s, c, k) => {
    const d = new Date(`${k}T12:00`); d.setDate(d.getDate() + 4);
    s.state.events.push({ id: 'ov', title: 'Festival', date: k, endDate: d.toLocaleDateString('sv'), allDay: true, start: '09:00', end: '10:00', repeat: 'none', until: '', alert: 'none' });
    s.save();
  }, shift(wed, 1));
  await wait(500);
  check('an overlapping event takes the next lane (a line), the first keeps the band',
    await p.locator('.span-band').count() >= 1 && await p.locator('.span-line.l1').count() >= 1);
  check('…and continues into the next week with a square edge', await p.evaluate(() => [...document.querySelectorAll('.span-band, .span-line')].some((x) => !x.classList.contains('starts'))));
  await p.screenshot({ path: path.join(__dirname, 'out', 'multiday-month.png') });

  // The day view lists both on an overlapping day
  await dayBtn(shift(wed, 2)).click(); await wait(900);
  check('a day with both shows both', await p.locator('.event:has-text("Busan trip")').count() === 1 && await p.locator('.event:has-text("Festival")').count() === 1);
  await p.screenshot({ path: path.join(__dirname, 'out', 'multiday-day.png') });

  // Alerts: an event over days reminds once (on its first day)
  const fires = await p.evaluate(async (k) => {
    const s = await import('./js/store.js');
    const e = s.state.events.find((x) => x.title === 'Busan trip');
    return [0, 1, 2].map((i) => { const d = new Date(`${k}T12:00`); d.setDate(d.getDate() + i); return s.occursOn(e, d.toLocaleDateString('sv')); }).join();
  }, wed);
  check('its alert belongs to the first day only', fires === 'true,false,false', fires);

  // Repeats: a yearly New Year trip (Dec 30 → Jan 1) comes back across the next year's boundary,
  // and a weekly Fri → Sun one covers each weekend.
  const rep = await p.evaluate(async () => {
    const s = await import('./js/store.js');
    const y = new Date().getFullYear() - 1;
    const ny = { id: 'ny', title: 'New Year', date: `${y}-12-30`, endDate: `${y + 1}-01-01`, allDay: false, start: '20:00', end: '10:00', repeat: 'yearly', until: '' };
    const part = (k) => { const x = s.eventPart(ny, k); return `${x.day}/${x.days}${x.allDay ? 'a' : ''}`; };
    const wk = { id: 'wk', title: 'Weekend', date: '2026-01-02', endDate: '2026-01-04', allDay: true, start: '09:00', end: '10:00', repeat: 'weekly', until: '2026-01-31' };
    return {
      covers: [`${y + 1}-12-29`, `${y + 1}-12-30`, `${y + 1}-12-31`, `${y + 2}-01-01`, `${y + 2}-01-02`].map((k) => s.eventCovers(ny, k)).join(),
      parts: [`${y + 1}-12-30`, `${y + 1}-12-31`, `${y + 2}-01-01`].map(part).join(' '),
      start: s.spanStartOn(ny, `${y + 2}-01-01`),
      weekly: ['2026-01-08', '2026-01-09', '2026-01-11', '2026-01-12', '2026-01-30', '2026-02-01', '2026-02-06'].map((k) => s.eventCovers(wk, k)).join(),
    };
  });
  check('a yearly trip over New Year repeats across the year boundary', rep.covers === 'false,true,true,true,false', rep.covers);
  check('…with the right part each day (first timed, middle all day, last timed)', rep.parts === '1/3 2/3a 3/3', rep.parts);
  check('…and Jan 1 belongs to the trip that started Dec 30', rep.start === `${new Date().getFullYear()}-12-30`, rep.start);
  check('a weekly Fri–Sun event covers every weekend until its end date', rep.weekly === 'false,true,true,false,true,true,false', rep.weekly);

  // Moving the start moves the end with it
  await p.click('.event:has-text("Busan trip")'); await wait(500);
  await p.fill('#editor .field:has-text("Starts") input[type=date]', shift(wed, -7));
  await p.locator('#editor .field:has-text("Starts") input[type=date]').dispatchEvent('change');
  check('moving the start day keeps the length', await p.locator('#editor .field:has-text("Ends") input[type=date]').inputValue() === shift(wed, -5));
  await p.click('#editor [aria-label="Cancel"]'); await wait(400);

  check('no page errors', !p.errors.length, p.errors.join('; '));
  await done(b);
})();
