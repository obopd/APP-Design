// Walks every screen in light and dark mode and reports page errors, console errors,
// content wider than the screen and buttons smaller than a comfortable tap.
// Screenshots go to tests/out/audit/. Run after tests/start.sh: node tests/audit.js
const fs = require('fs');
const path = require('path');
const { T, browser, phone, inApp, filmProject, chooseMode, check, wait, done } = require('./helpers');

const OUT = path.join(__dirname, 'out', 'audit');
fs.mkdirSync(OUT, { recursive: true });

async function inspect(p, name, issues) {
  await wait(450);
  const found = await p.evaluate(() => {
    const W = innerWidth;
    const out = { wide: [], small: [] };
    const visible = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05; };
    const inScroller = (el) => { for (let a = el.parentElement; a; a = a.parentElement) { const s = getComputedStyle(a); if (/(auto|scroll|hidden|clip)/.test(s.overflowX) && a !== document.body && a !== document.documentElement) return true; } return false; };
    const label = (el) => `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}.${[...el.classList].join('.')}${el.getAttribute('aria-label') ? `[${el.getAttribute('aria-label')}]` : ''}`;
    for (const el of document.querySelectorAll('body *')) {
      if (!visible(el) || el.closest('[hidden]')) continue;
      const r = el.getBoundingClientRect();
      if ((r.right > W + 1 || r.left < -1) && !inScroller(el) && getComputedStyle(el).position !== 'fixed') out.wide.push(`${label(el)} (${Math.round(r.left)}..${Math.round(r.right)})`);
    }
    for (const el of document.querySelectorAll('button, a[href], input[type=checkbox], [role=button]')) {
      if (!visible(el) || el.closest('[hidden]') || el.disabled) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 28 || r.height < 28) out.small.push(`${label(el)} ${Math.round(r.width)}×${Math.round(r.height)}`);
    }
    // In another language: visible words still in English (a missed translation).
    out.english = [];
    if (document.documentElement.lang !== 'en') {
      const texts = [];
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const el = n.parentElement;
        if (!el || !visible(el) || el.closest('[hidden], .rv-card, .bubble, .field-edit, textarea, .org-main b, .deck-name, .todo-title, .event, .chip-ev, .chip-due, .dday-title, .nt-code')) continue;
        texts.push(n.nodeValue);
      }
      for (const el of document.querySelectorAll('[aria-label], [placeholder]')) if (visible(el)) texts.push(el.getAttribute('aria-label') || '', el.getAttribute('placeholder') || '');
      const OK = /^(D-Day|YouTube|Anki|FSRS|SM-2|km|Supabase|iPhone|Android|ID|OK|MCAT|Planner|deck|tag|is|due|prop|lapses|card|note|Front|Back|Text|Cloze|INT|EXT|App|Instagram|Google|Apple|Maps|Naver|Kakao|Default|Biology|French|Languages|Night|Bus|Basic|Film|Study)$/i;
      for (const t of texts) for (const w of t.match(/[A-Za-z]{3,}/g) || []) if (!OK.test(w)) out.english.push(w);
    }
    return { wide: [...new Set(out.wide)].slice(0, 8), small: [...new Set(out.small)].slice(0, 8), english: [...new Set(out.english)].slice(0, 12) };
  });
  await p.screenshot({ path: path.join(OUT, `${name}.png`) });
  if (found.wide.length) issues.push(`${name}: wider than screen → ${found.wide.join(', ')}`);
  if (found.small.length) issues.push(`${name}: small tap targets → ${found.small.join(', ')}`);
  if (found.english.length) issues.push(`${name}: still English → ${found.english.join(', ')}`);
}

(async () => {
  const b = await browser();
  const issues = [];
  for (const theme of ['light', 'dark']) {
    const p = await phone(b, theme === 'light' ? 'a@x' : 'b@x');
    const consoleErrors = [];
    p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) consoleErrors.push(m.text()); });
    await inApp(p, (s, c, t) => {
      s.state.settings.theme = t;
      const k = new Date().toISOString().slice(0, 10);
      s.state.todos.push({ id: 'a1', title: 'Read chapter 4 of a rather long book title that wraps', date: k, repeat: 'none', important: true, notes: '' },
        { id: 'a2', title: 'Stretch', date: k, repeat: 'daily', until: '', doneOn: {}, track: 'count', values: {} });
      s.state.events.push({ id: 'e1', title: 'Seminar', date: k, allDay: false, start: '10:00', end: '11:30', repeat: 'none', alert: '15', notes: '' });
      s.state.ddays.push({ id: 'd1', title: 'Graduation', date: k, yearly: false });
      s.save({ personal: true });
    }, theme);
    await p.reload(); await wait(1800);
    const shot = (n) => inspect(p, `${theme}-${n}`, issues);
    await shot('calendar-month');
    await p.locator('.cal-rows .row').nth(1).locator('button').nth(3).click();
    await shot('calendar-day');
    await p.click('#calendar .cal-title'); await wait(900);
    await p.click('.grid-btn:visible').catch(() => {}); await shot('calendar-expanded-week');
    await p.click('.grid-btn:visible').catch(() => {}); await shot('calendar-expanded-month');
    await p.click('.grid-btn:visible').catch(() => {}); await wait(1000);
    await p.click('#search-btn'); await p.fill('.search-input', 'e'); await shot('search'); await p.click('.search-cancel');
    await p.click('#bell').catch(() => {}); await shot('bell'); await p.keyboard.press('Escape');
    await p.click('.tab[data-view=dday]'); await shot('dday');
    await p.click('.tab[data-view=chat]'); await shot('chat-list');
    await p.click('.chat-row >> nth=0').catch(() => {}); await shot('chat-open');
    await p.click(`button[aria-label="${T('Back to chats')}"]`).catch(() => {});
    await p.click('.tab[data-view=settings]'); await shot('settings');
    await p.click('.tab[data-view=calendar]'); await wait(300);
    await filmProject(p, theme === 'light' ? 'Vadiemens' : 'Night bus');
    await shot('film-calendar');
    await p.click('.tab[data-view=write]');
    for (const s of ['Theme', 'Characters', 'Plot', 'Script']) { await p.click(`.write-tabs button:has-text("${T(s)}")`); await shot(`write-${s.toLowerCase()}`); }
    await p.click('.tab[data-view=organize]');
    for (const s of ['Supplies', 'Locations', 'Cast', 'Budget', 'Shoot']) { await p.click(`.org-tabs button:has-text("${T(s)}")`); await shot(`organize-${s.toLowerCase()}`); }
    await p.click('#view-organize button.page-add'); await shot('organize-shoot-sheet'); await p.click(`#org-sheet button[aria-label="${T('Cancel')}"]`);
    await p.click('.tab[data-view=preview]'); await shot('preview-concept');
    await p.click(`.pv-tabs button:has-text("${T('Result')}")`); await shot('preview-result');
    await p.click('.tab[data-view=chat]'); await shot('film-chat');
    // Study mode (with an imported Anki deck: images, cloze, subdecks)
    await p.click('.tab[data-view=calendar]'); await wait(300);
    await chooseMode(p, 'Study'); await wait(1800);
    await shot('study-decks-empty');
    await p.setInputFiles('#apkg-input', path.join(__dirname, 'db', 'new-format.apkg')); await wait(2000);
    await p.click('.layer .ask-btn.primary').catch(() => {}); await wait(300);
    await shot('study-decks');
    await p.click(`.deck-name:has-text("${T('MCAT')}")`); await shot('study-overview');
    await p.click('.study-now'); await shot('study-front');
    await p.click('.rv-show'); await shot('study-back');
    await p.click(`.rv-tools [aria-label="${T('Card menu')}"]`); await p.click(`.layer .menu-item:has-text("${T('Card info')}")`); await shot('study-card-info');
    await p.click('.layer .ask-btn.primary'); await wait(200);
    await p.keyboard.press('Escape'); await wait(300);
    await p.click(`.ov-actions .pill:has-text("${T('Options')}")`); await shot('study-options'); await p.click(`#study-sheet [aria-label="${T('Cancel')}"]`); await wait(300);
    await p.click(`.ov-actions .pill:has-text("${T('Add')}")`); await shot('study-add');
    await p.click(`#study-sheet [aria-label="${T('Note types')}"]`); await shot('study-note-type');
    await p.locator('#nt-sheet ul.nt-list:last-of-type .nt-row').first().click(); await shot('study-template');
    await p.locator('#nt-sheet .sheet-head .icon-btn').first().click(); await wait(300);
    await p.click(`#nt-sheet [aria-label="${T('Note types')}"]`); await shot('study-note-types');
    await p.click(`#nt-sheet [aria-label="${T('Close')}"]`); await wait(300);
    await p.click(`#study-sheet .field:has-text("${T('Type|note')}") .select-btn`); await p.click(`.layer .menu-item:has-text("${T('Image Occlusion')}")`); await shot('study-add-io');
    await p.click(`#study-sheet [aria-label="${T('Close')}"]`); await wait(300);
    await p.click('.tab[data-view=browse]'); await shot('study-browse');
    await p.click('.tab[data-view=stats]'); await shot('study-stats');
    await p.click('.tab[data-view=decks]'); await wait(300);
    while (await p.locator('.back-btn').count()) { await p.click('.back-btn'); await wait(200); }
    await p.click('.mode-btn'); await p.click(`.layer .menu-item:has-text("${T('Planner')}")`); await wait(1800);
    check(`${theme}: no page errors`, !p.errors.length, p.errors.join('; '));
    check(`${theme}: no console errors`, !consoleErrors.length, consoleErrors.slice(0, 3).join('; '));
    await p.ctx.close();
  }
  console.log(issues.length ? `\nLayout notes:\n- ${issues.join('\n- ')}` : '\nNo layout issues found.');
  await done(b);
})();
