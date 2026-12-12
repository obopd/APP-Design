# CLAUDE.md

Guidance for AI assistants working in this repository.

## What this is

**Planner**: a personal calendar / to-do / schedule PWA for **iPhone** (Safari → Share → Add
to Home Screen) and **Android** (Chrome → Install app). The owner (film director, photographer, reader, college student) builds it
**from their phone** through Claude Code, with no laptop. So:

- No build step, no npm, no bundler: plain HTML/CSS/JS ES modules that run as-is.
- Anything the owner does by hand (Supabase dashboard, SQL) must work in a mobile browser,
  explained step by step in plain language, as **one copy-paste block** where possible.
- Build what the owner describes; check with them before inventing large features.
- **Anyone with the link may create an account.** Accounts are private; the only ways
  another user sees anything are explicit per-item sharing with an accepted friend and film
  project collaboration. Never add any other way to reach someone else's data, and never
  weaken RLS.

## Design rules (from the owner)

- **Minimalist**: clean, small sizes, few words, icons over labels. Default colors black &
  white; accent color and light/dark are chosen in Settings. Check light + dark.
- **Fonts**: headings, dates, numbers in **Fraunces** (semi-bold, upright, never italic)
  via `.display` / `--display`; small UI text in the system sans-serif.
- **Never iPhone system pop-ups**: no `confirm` / `alert` / `prompt`, no native `<select>`.
  Use `ask` / `tell` / `askText` / `askDate` / `pick` / `pickMany` / `selectButton` /
  `snack` from `js/ui.js` (red button for deletes). Forms use `novalidate`.
- **Opening any sheet or card must not focus a text field** (no keyboard until tapped).
- **No haptics** (removed at the owner's request).
- **Languages**: every text the app shows goes through `tr()` / `trn()` (`js/i18n.js`), written
  in English; each language file (`js/lang/ko.js`, `ja`, `zh`, `es`, `fr`) gives its own
  *natural* wording (not word for word; Korean in polite 해요체, Anki's own terms in study mode).
  Keys are the English text with `{0}` `{1}` placeholders; a word with two meanings gets a
  context after `|` (`'Due|study'`, `'Theme|appearance'`, `'Back|nav'`), never shown in
  English. Built-in study names stay English in the data and are shown via `shownName()`.
  Any new text needs all five translations (the `i18n` test fails otherwise). Dates / numbers
  use `locale` (Intl), never hard-coded English. CJK headings use the system bold sans
  (Fraunces has no CJK); Korean breaks between words (`keep-all`).
- **Android**: the system Back closes the top sheet / menu, leaves a day, chat, deck or review,
  then returns to the first tab (`js/platform.js`: `onBack`, `syncBack`, history entries, Android
  only); long-press menus are blocked on the app; Settings offers "Install" when Chrome allows
  (`beforeinstallprompt`). iPhone behaviour is unchanged.
- **Computers** (mouse / trackpad): ← / → move by month / week, Esc returns to the month,
  Enter sends a chat message (Shift+Enter = new line; phones keep Enter = new line), Esc closes
  search in one press. The layout is still the phone one, centered.
- **No text selection** (no blue highlight) anywhere except chat messages (`.bubble`) and
  fields you type in: `body` has `user-select: none`, inputs / textareas opt back in.
- Animations only animate `transform` / `opacity` (FLIP), never layout. Measure with CDP
  4× CPU throttling and rAF frame times. Sheets (`js/motion.js`) slide away on close, fade
  their backdrop and can be dragged down by the grabber / header; tabs fade in
  (`.view-enter`); buttons give a small press scale; all respect `prefers-reduced-motion`.
- Dark mode: sheets sit on a raised surface (`--bg #1c1c1e`, fields `#2c2c2e`); the selected
  segment is a lighter pill. Small controls get invisible enlarged tap areas (`::after`).
- **Dock**: floating rounded bar like the iPhone dock (52px, radius 26px, frosted, icons
  only, no +). Normal: Calendar · D-Day · Chat · Settings. Film mode: Calendar · Write ·
  Organize · Preview · Chat · Settings. Study mode: Decks · Browse · Stats · Settings. A tab = `.tab[data-view]` in `index.html` + a
  `#view-<name>` container, switched by `view.tab` in `js/app.js`. Adding happens with +
  next to section headings and by tapping an empty hour.

## Features

**Calendar** (`js/calendar.js`, `js/app.js`): a perfect square card (always 6 rows),
"Month Year" centered between ‹ ›; Sundays red, Saturdays blue (`--sun` / `--sat`). The
app icon (`#brand`) is at the top; search (`#search-btn`) top-left, bell (`#bell`)
top-right. No date selected → only the calendar, centered (`.has-dday` shifts it when
today's D-Days show above; film mode shows the project name there, 1:1). Tapping a date
rolls the month up into that week (FLIP: `render()` measures, switches layout, `flip()`
animates; `.cal-rows-inner` slides under a `clip-path`; `--dur` .65s open, `.closing`
.75s back) and shows the day in two columns: to-dos left, hourly timeline right
(`HOUR_PX` in day.js = `--hour` in CSS). Tap the date / month name or swipe down to go back.
Intl formatters are cached (`fmt()` in util.js).

**Expanded calendar** (grid button right of the month name): 1st tap = this week as 7
rows, 2nd = taller month grid (3 chips/day, else 2 + "+n"), 3rd = back. Shows all events
and to-dos with a due date (chips `.chip-ev` / `.chip-due`; `.event` is the timeline
block). Swipes / ‹ › move by week or month; a day opens its normal view and going back
returns to the same form. Last form saved in `planner.expand`. Motion: `growExpanded` /
`leaveExpanded` / `swapExpanded`, outline `#x-frame` (the only size animation: an empty
box), `resetExpandedMotion` for rapid taps.

**Day view** (`js/day.js`): "Routines" section on top (shaded box) and "To-do" below,
both always shown, same indents, each with its folder tree, display-font heading, open
count and + (folder-plus icon left of it). Done mark = slim vertical dash (`.dash`) in a
30×36 tap area; done = gray line-through. Tapping the text opens the editor. A divider
stretches either column to full width (`layout`: split | todo | schedule, kept across days);
sideways swipe on empty list space returns to split. Swipe a to-do left = **postpone**
(Tmrw / Date, Undo snack; routines move only that day via `skipOn`).
Folder heading: tap the name = folder sheet (rename / color / share / delete / sub-folder),
+ = new to-do in it, elsewhere = fold. **Hold a to-do ~0.45s and drag** (`makeMovable`):
between two to-dos = put it there (a `.todo-gap` opens there, rows slide by FLIP; that list is
renumbered in `todo.order`),
onto a folder heading = last in that folder, onto a section heading = out of any folder;
Undo snack when the folder changes; the list auto-scrolls at its edges; page scroll is
blocked while moving. Sort = done last, then `order`, then starred.

**To-dos & events** (`js/editor.js`): repeat daily / weekly / **days of week** (tap weekdays,
`days`; default = the Date's weekday until one is tapped) / every 2 weeks / monthly / yearly
with optional Until; routine to-dos checked off per day (`doneOn`). **Every
unfinished one-off to-do moves forward to today** until checked off (`rollsOver`,
`todoDate`; computed, never written on open, so opening can't create a sync edit); it shows
its original date as a small gray tag, and checking it off pins `date` to that day.
**Tied to-dos** ("do one of these"): editor "Or" field (`pickMany`) gives them one `tie` id
(`setTie`; they join its folder; an empty pick takes just that one out). Drawn together
(`li.tie`) joined by one curved line on the left; doing any one covers the others that day
(`coveredOn`, faded; line turns accent) and they count once (`openCount`). Old `choices`
to-dos are split into tied to-dos in `load()` (`untangleChoices`). **Due date** (one-off only): starred from its due day, "D-3" tag (instead of the date tag).
**Tracking** (optional): Count, Distance (km, `formatKm`; "5,2" accepted) or Time (stopwatch `timer: { key, start }`, start = epoch ms,
`null` = paused; ▶ / ⏸ pause / ■ stop; pause and stop add the time to `values[dateKey]`); tapping "Routines" shows per-routine stats. **Important ★** = accent
dot. **Folders** nest ("Academic/Biology"); open/closed saved in
`category.open`; underline color from 20 `FOLDER_COLORS` (`js/folders.js`); a folder shows
in a day if it has that day's to-dos; Settings lists them (rename/recolor/sub-folder/
delete), hidden when there are none. A folder also shows **empty** in its home section
(`folderHome`: `category.section` set where it was made, else where its to-dos are).

**Events over several days** (`endDate`; store.js `spanOf`, `spanStartOn`, `eventCovers`,
`eventPart`): the editor's event form has Starts / Ends dates (moving Starts keeps the length).
A timed one runs from `start` on its first day to `end` on its last; in the day view the first
day shows "10:00 →" to midnight, middle days sit in the all-day row ("Day 2 of 3"), the last
day "→ 11:00" (title at the block's bottom, `.cont`). On the month: a soft band behind the
dates across the days (`spanBars`, rounded where it starts / ends, square where it continues
into the next week), no dot; an overlapping one gets a thin line under the dates; more show
in the day view. Repeats repeat the whole span; alerts fire once, on the first day.

**D-Day** (`js/dday.js`): countdowns ("D-12" / "D-Day" / "D+30"), yearly ones roll over
(`ddayTarget`). On the day itself they show above the calendar as a swipeable row with
custom pointer handling (not scroll-snap: iOS mis-centered it); `place()` re-centers after
fonts load and on resize.

**Accounts & sync** (`js/cloud.js`, `js/account.js`, `supabase/setup.sql`): email +
password; a minimal login page gates the app (`body.gated`). Supabase REST via `fetch` (no
SDK), 12s timeout; tokens in `planner.auth`; email links handled by `handleAuthRedirect()`;
auth errors mapped by `error_code` in `friendly()`. Local-first: state in `planner.v1`,
whole state = one `planner_data` row per user (RLS own row). Push ~1.5s after edits, pull
on open / foreground / online. If both sides changed, `mergeStates` does a **three-way
merge** against the last synced copy (`planner.syncbase`): items by id, field by field;
deletes apply unless edited elsewhere; same-field conflicts → newer edit. Writes are
conditional on `updated_at` (re-merge up to 3×). A restored backup (`meta.replacedAt`)
overwrites instead. First sign-in with data on both sides asks which to keep. **Sign-out**
syncs, warns about unsynced edits, removes this phone's push subscription, then clears the
planner and per-user caches. **Delete account** (Settings, red, asks first): removes the
person's `study-media` files (`listFiles`), then the RPC `delete_my_account()` deletes the
`auth.users` row (every table cascades), then signs out. If localStorage is full, `storeItem` clears re-downloadable
caches (`DISPOSABLE` in store.js) and retries; `save()` warns once if it still fails.
**Weekly backups** (maintenance.sql): nightly job keeps 5 copies per person
(`planner_backups`, read own only); Settings → "Weekly copies · Restore…".

**Friends & sharing** (`js/social.js`, `js/people.js`, `supabase/social.sql`): unique **ID**
(`profiles.handle`, a–z 0–9 _ . 3–20) only for finding friends; **Name**
(`profiles.nickname`) is what everyone sees (`displayName(id)`, `loadProfiles(ids)`).
Friend requests must be accepted. Settings friends list folds (`planner.friendsopen`).
Bell sheet: requests, accepts, shares, check-offs. Sharing per to-do / event / folder
(`sharedWith`); `publishShares()` keeps one `shares` row per item+friend; friends see them
dashed ("Shared" section / timeline), read-only, and can check off shared to-dos
(`share_checks`, applied by the owner's app). Refresh on open, foreground, every 60s, bell.
Missing tables (PGRST205) → bell/Share hidden, "Not set up yet".

**Chat** (`js/chat.js`, `js/chatview.js`, `js/live.js`, `supabase/chat.sql`): personal and
group chats, text 1–1000 chars, hold your own message to delete. Opening slides in from the
right (420ms, cubic-bezier(.32,.72,0,1)); ‹ or **swipe right** (`swipeBack`) goes back; the
open chat is a full page and the dock fades (`body.chatting`). Sending keeps the keyboard
up; swiping down on messages folds it. While typing in page fields the dock fades
(`body.typing`); don't re-pin layouts to the visual viewport (it fought iOS scrolling);
bottom padding eases to 0 and messages stack from the bottom. Unread = after
`chat_members.last_read`. The Home Screen icon badge = unread chats + new bell items
(`paintAppBadge` in app.js; 0 when signed out). **Instant**: a Realtime WebSocket (`live.js`, Phoenix protocol,
joined once the `system` reply confirms) nudges fetches; polling is the fallback (3s / 9s,
or 15s / 45s while live). Cache `planner.chat` (last 200 per chat). Messages older than a
year are deleted nightly.

**Push notifications** (`js/push.js`, `supabase/push.sql`, Edge Function
`supabase/functions/push/index.ts`): Settings → Alerts "Turn on" (needs a tap) subscribes
this phone (`VAPID_PUBLIC_KEY` in config.js, read via `import * as config`;
`save_push_subscription` RPC; local `planner.push`). The app uploads personal alerts for the
next **30 days** (`replace_push_alerts`, on open and on change; film project alerts stay
local). DB triggers push chat messages, friend requests/accepts, first shares and project
invites; pg_cron sends due alerts each minute (skipped if >30 min late). The function is
called only by the database with `x-push-secret` (Vault) and gets the VAPID keys from
`push_settings(secret)`; it forgets endpoints answering 404/410. The service worker always
shows a notification; tapping opens its tab (`view`). With push on, local alerts show only
the in-app toast. Limits: iOS 16.4+, app on the Home Screen.

**Search** (`js/search.js`): card from the top; searches to-dos, events, D-Days, cached
chats and (film mode) writing; results go to the day, chat, D-Day tab or Write section.

**Modes**: **press and hold the logo** ~0.9s → a menu Planner · Film · Study (`switchMode` in
filmui.js, the dissolve with that mode's logo tile; the Decks page has its own small logo
button, `.mode-btn`, since study mode has no Calendar tab). Modes are exclusive per device.

**Film Production Mode** (`js/film.js`, `js/filmui.js`, `supabase/film.sql`): Film in the mode
menu → `html.film`, the logo becomes a clapperboard (CSS only); saved per
device (`planner.film`). The switch animation lives in `js/cinema.js` (`playFilmSwitch`), a **dissolve** (the
owner's choice, 1.4s): the page eases back and fades out, the logo
tile (`.fx-mark`, a copy of `#brand`'s art, 76px) fades into the empty middle — entering, the
slate's arm softly claps shut; leaving, the calendar icon — and the new mode fades in from
slightly closer; the switch happens at 560ms while the page is invisible (two halves:
`fx-dissolve-out`, then `fx-after` → `fx-dissolve-in`, so the new mode's tab doesn't flash; its
`.view-enter` is dropped at the end); reduced motion = instant. The owner rejected a dramatic clapperboard show (too much). **Film look** (styles.css "Film mode's own look"): `:root.film` swaps the
palette — light = "script paper" (warm off-white `#f6f1e8`, ink text), dark = "screening
room" (warm black `#0d0c0a`, cream text) — with a tungsten-amber accent over the chosen
accent, warm sheets in dark, film-strip sprocket holes down both edges of the month card
(`--perf`, month mode only), and the status bar color follows `--bg` (`applyTheme`). **Background**: still film grain + vignette (the owner's choice), a fixed `body::before` layer; in film
mode cards use `--card` with a soft shadow, pinned headers / script bar / composer are
frosted `--glass`, to-do rows are transparent (swipe actions only show while swiping,
`:has`), timeline hour labels have no fill. The project name chip / clapperboard opens the projects card (New /
Invite / Rename / Delete or Leave; leaving film mode is only through the logo menu). The calendar, editor, folders and expanded grid
then show **only the project's** items: `cur()` returns the lists set by `useLists()`;
`save()` goes to `film.persist()` (row-per-item upsert into `project_items`, merged by object
identity); personal saves pass `{ personal: true }`. Collaborators = invited accepted
friends with full access, plus one project group chat (the Chat tab opens it directly).
Kinds the database refuses (`23514`, setup not run) are held on the phone per kind
(`needsSetup`) while others sync. Refresh every 15s in film mode. Cache `planner.filmdata`.

- **Write** (`js/write.js`): Theme · Characters (both in the `story` doc, `docKey()`) · Plot
  (acts of cards) · Script (screenplay blocks; Enter = next type, "INT."/"EXT." → scene).
  **One editor at a time**: Edit takes a 2-minute lock (`project_docs.locked_by`, renewed by
  autosave and a 45s heartbeat). Edits insert/remove elements in place and buttons use
  `tapBtn` so the keyboard never folds and the page never jumps. Page tops are pinned
  (`.page-sticky`).
- **Organize** (`js/organize.js`): Supplies · Locations · Cast · Budget · **Shoot**. Entries
  are project items (`supply`, `location`, `actor`, `expense`, one `budget` with currency
  and total) in `lists.org`. Budget totals planned / spent / left / unpaid. **Shoot days**
  are project calendar events with `shoot: { location, scenes: [{ id, label }], cast }`;
  titles are renumbered "Shoot day N" by date after any change; scenes come from the
  script's scene headings (else Plot cards); speaking actors are added from the scenes;
  "Copy call sheet" copies plain text.
- **Preview** (`js/preview.js`): **Concept** images are shrunk on the phone (≤1600px JPEG +
  ≤480px thumb) and uploaded to the private bucket `concepts/<project id>/` (members only);
  items of kind `concept`; signed links (2h, `planner.previewurls`); full-screen viewer with
  swipe, ‹ › reorder (`order`), caption, delete. **Result** = one YouTube link (kind
  `result`), big thumbnail, plays in an embedded youtube-nocookie iframe; redraws that change
  nothing are skipped so refreshes don't restart it; leaving the tab stops it.

**Study mode** (Anki-style flashcards; `html.study`, `planner.study` = '1' on this device):
- **Scheduler** (`js/srs.js`, pure): FSRS-5 (default weights, Stability / Difficulty, target
  retention) or SM-2 per preset; learning / relearning steps in minutes; days start at 4:00
  (`dayOf`, `dayStart`); seeded fuzz so a button's label matches its result; leeches (tag
  `leech`, suspend or tag only). `answer(card, rating, preset, now)` → `{ card, log, leech }`.
- **Text** (`js/cardtext.js`): note types = fields + templates (`{{Field}}`, `{{FrontSide}}`,
  `{{cloze:Text}}`, `{{type:Back}}`, `{{#F}}…{{/F}}`); built-ins Basic, Basic (and reversed),
  Basic (optional reversed), Basic (type in the answer), Cloze. Card HTML (typed or imported)
  only reaches the page through `safeFragment` (allow-listed tags / styles, rebuilt as DOM;
  `<img src>` only as a bare media name → `img[data-media]`; `[sound:x]` → `.snd` slot;
  `cleanHtml` turns both back into Anki's form when saving). With `{ card: true }` (a shown
  card) formulas are drawn and the deck's own classes / ids become `x-name` / `xid-name`; in
  the editor they're kept aside as `data-cls` / `data-xid`.
- **Formulas** (`js/tex.js`, own TeX → MathML, no library): `\( \)`, `\[ \]`, `[$]`, `[$$]`;
  fractions, roots, scripts, big operators, Greek, accents, `\left \right`, matrices / cases /
  align, `\ce{}` (chemistry subset); a cloze inside a formula becomes `\class{cloze}{…}`.
- **Note types** (`js/studytypes.js`, `#nt-sheet`, opened by the cards icon next to Type in the
  add sheet): copy / rename / delete a type; add / rename (notes and `{{templates}}` follow) /
  move / delete fields; add / delete card types (cards made or deleted, ords shift); edit each
  card's Front / Back and the type's Styling with a live preview of a real note. Built-in types
  are edited as a saved copy with the same id. Styling (`type.css`, Anki's) goes through
  `scopedCss`: allow-listed properties, no `url()` / @-rules (except @media) / fixed positions;
  `.card` = the card itself (its colours and font stay the app's), `.nightMode` = dark; one
  `<style id="card-styles">`, each type's cards carry `nts-N` (`styleClass`). Scripts never run.
- **Image occlusion** (`js/occlusion.js`, built-in `nt-io`, `type.io = { occl, image }`): Anki's
  own format, one cloze per shape in the Occlusion field
  (`{{c1::image-occlusion:rect:left=.1:top=.2:width=.3:height=.1:oi=1}}`, fractions of the
  picture; old pixel values work; ellipses and polygons too); `oi=1` = hide all, guess one.
  Cards render the picture in `.io-slot` and `paintOcclusion` lays boxes over it. The add sheet
  shows a picture area: drag to draw a box, tap to pick, trash to delete; a new note's boxes are
  numbered in order, an edited note keeps its numbers. Imported Anki occlusion types (script
  templates) get `io` and these templates (`ioTemplates`).
- **Media** (`js/studymedia.js`): images / sounds / videos by name, kept on the phone
  (IndexedDB store `media`: `{ name, blob, uploaded }`) and uploaded in the background (3 at a
  time, resumes on open / online) to the private bucket `study-media` at
  `<user id>/<sha-256 of name>.<ext>` (study.sql; owner-only policy); other devices download
  a file the first time a card needs it (signed link) and keep it. `fillMedia(root)` fills
  images and players (sounds autoplay when a side appears: front's first, then the answer's
  own). The editor's photo button shrinks a photo to ≤1600px JPEG (`pickImage`).
  `cleanupMedia` deletes files no note or template uses any more (phone + bucket; files added
  in the last 10 minutes are kept); it runs after sync and a few seconds after notes change.
- **Data** (`js/study.js`, `supabase/study.sql`): IndexedDB `planner-study` (items, reviews,
  meta; per user, cleared on sign-out), all in memory. `study_items` rows (`kind` deck /
  preset / notetype / note / card, `data` jsonb, `deleted` tombstones) + append-only
  `study_reviews`; RLS own rows; server time (`updated_at` / `synced_at`, trigger) is the pull
  cursor (5s look-back); push dirty rows in batches of 200 (upsert); newest `mod` wins per item.
  Missing tables → works on the phone only, with a note on Decks. `nextCard` / `dueCounts`:
  learning due now → reviews and new cards mixed (daily limits from today's review log) →
  learning within 20 min; filtered decks (`deck.filtered = { query, order, limit }`) study a
  search. Sibling cards bury until tomorrow (`card.buried` = day number).
- **Screens**: Decks (`js/studyui.js`): deck tree with New / Learning / To review counts,
  overview (Study now, Add, Browse, Options, Custom study, subdeck / move into another deck /
  rename / delete), review
  page (`body.studying`, dock hidden; Show answer → Again / Hard / Good / Easy with intervals;
  Undo; card menu: edit, flag, bury, suspend, card info; computers: Space / Enter, 1–4, Z,
  Esc), add / edit sheet (`#study-sheet`, contenteditable fields with B / I / U / […] cloze,
  tags, duplicate check per note type; adding stays open), deck options presets, card info
  with history. Browse (`js/studybrowse.js`): Anki search syntax (`js/studysearch.js`: words,
  quotes, or, -, ( ), field:, deck:, tag:, note:, card:, flag:, is:, prop:, added:, rated:,
  introduced:) + sort + select → bulk suspend / flag / move / tags / reset / delete. Stats
  (`js/studystats.js`): today, card counts, future due, reviews, intervals, true retention,
  hourly, answer buttons, FSRS memory; SVG bars, tap for numbers.
- **Anki import** (`js/anki.js`, Decks ↓; the file input has no `accept` so iOS lets you
  pick .apkg): reads only the zip's directory and the collection from the File (`slice`),
  then only the media files the notes / templates use (`importMedia`: legacy JSON map or
  newest zstd + protobuf map, files zstd-compressed in the newest format), so a 250 MB deck
  doesn't load whole; re-importing a deck fills in missing media. Newest format: `collection.anki21b`
  decompressed by `js/zstd.js` (own RFC 8878 decoder), schema-18 tables (notetypes / fields /
  templates / decks / deck_config with protobuf blobs, WITHOUT ROWID tables read as index
  b-trees); the `collection.anki2` next to it is only a "please update" placeholder. Older
  format: JSON in `col`. Own read-only SQLite reader. Brings decks (nesting), option groups →
  presets, note types with templates, notes, cards with scheduling (FSRS memory from card
  data or estimated), review log; ids `anki-*` so re-imports skip. Fixtures:
  `tests/db/make-apkg.py` (old; `--io` adds an image occlusion note) and `tests/db/new-format.apkg` (from `make-apkg-new.py`,
  needs the zstandard module).

**Keep-awake**: `.github/workflows/keep-awake.yml` calls `ping()` every 3 days so the free
Supabase project doesn't pause.

## Codebase structure

```
index.html  styles.css  manifest.webmanifest  sw.js (offline cache, push, notification click)
fonts/       Fraunces (self-hosted) + OFL      icons/  icon.svg + 180/192/512 PNGs (512 also maskable),
             icon-mono-512 (Android themed icon), badge-96 (Android status-bar notification icon)
js/app.js    view state, render(), tabs, swipes, search/bell/notification navigation
js/util.js   h() DOM helper, ICONS, date helpers (local 'YYYY-MM-DD'), fmt()
js/store.js  state, save/storeItem, routines (occursOn, isDone), queries, folders, cur()/useLists
js/calendar.js  js/day.js  js/editor.js  js/folders.js  js/dday.js  js/postpone.js
js/ui.js     app dialogs and menus (ask, tell, askText, askDate, pick, pickMany, snack…)
js/motion.js sheet close animation + drag-down to close
js/cinema.js film mode switch animation (candidate styles)
js/config.js Supabase URL + publishable key + VAPID public key (all public)
js/cloud.js  auth, sync + merge, storage helpers   js/account.js  login page
js/settings.js  js/reminders.js (local alerts)  js/push.js  js/live.js  js/search.js
js/social.js  js/people.js  js/chat.js  js/chatview.js
js/film.js  js/filmui.js  js/write.js  js/organize.js  js/preview.js
js/srs.js  js/cardtext.js  js/study.js  js/studysearch.js  js/studyui.js  js/studybrowse.js
js/studystats.js  js/anki.js  js/zstd.js  js/studymedia.js  js/tex.js  js/studytypes.js
js/occlusion.js   (study mode)
js/i18n.js   tr / trn / locale, language choice (planner.lang)   js/lang/  ko ja zh es fr wording
js/platform.js  Android Back button, install prompt, isAndroid / isIOS
supabase/    setup → social → chat → film → push → maintenance → study (.sql, run in this order;
             all safe to re-run) + functions/push/index.ts
tests/       test suite (see below)          docs/  screenshots, logo images
docs/native-widgets/  the owner's chosen Lock Screen / widget designs for the native iOS app
             (mockups + README for the friend building it in Xcode; not built yet)
```

## Data model (`js/store.js`)

Keep the internal names as they are, or users lose data/sessions: `planner.v1`,
`planner.auth`, `planner.social`, `planner.friendsopen`, `planner.chat`, `planner.expand`,
`planner.film`, `planner.filmdata`, `planner.filmsection`, `planner.orgsection`,
`planner.previewsection`, `planner.previewurls`, `planner.syncbase`, `planner.push`,
`planner.study`, `planner.studytype`, `planner.studydeck`, `planner.lang`, IndexedDB `planner-study`,
`planner_data`, `study_items`, `study_reviews`, `planner-vN`.

```js
// localStorage planner.v1
{
  todos:  [{ id, title, date: 'YYYY-MM-DD', important, notes, category: id | null,
             repeat, until, done /* one-off */, doneOn: { key: true } /* routines */,
             due: '' | key, skipOn: { key: true }, track: 'none'|'count'|'time'|'distance',
             values: { key: number }, timer: { key, start: ms | null /* paused */ } | null,
             order? /* hand-sorted */, tie?: id /* alternatives share one */,
             days?: [0-6] /* repeat 'days': weekdays, 0 = Sunday */ }],
  events: [{ id, title, date, allDay, start: 'HH:MM', end: 'HH:MM', repeat, until,
             alert: 'none' | '<minutes before>', important, notes, shoot? /* film */,
             endDate? /* last day of an event over several days */ }],
  categories: [{ id, name, parent: id | null, open, color, section?: 'routine'|'todo' }],
  // todos / events / categories may have sharedWith: [friend user id]
  ddays: [{ id, title, date, yearly }],
  meta: { updatedAt, replacedAt? },
  settings: { theme: 'auto'|'light'|'dark', accent: 'mono'|'blue'|'red'|'green'|'orange'|'purple' }
}
// repeat: 'none'|'daily'|'weekly'|'days'|'biweekly'|'monthly'|'yearly'; until '' = forever
```

- Dates are local keys (`dateKey()`), never UTC ISO strings. `occursOn(item, key)` decides
  repeats (monthly/yearly from the 31st fall on the last day of short months).
- Use `isDone` / `toggleDone`, `isStarred`, `todosOn`; never `todo.done` directly.
- Deleting a folder moves its contents up a level. All-day alerts fire at 9:00 minus offset.
- Changing the shape: bump the key and migrate in `load()`. Never drop user data.
- Mutate state, then `save()` (listeners re-render). Save after animations finish.
  Only cloud.js applies remote data (`save({ touch: false })` / `replaceAll(…, { touch: false })`).

## Conventions

- Vanilla ES modules, 2-space indent, single quotes, semicolons. Comments only for the why.
- DOM via `h(tag, props, ...children)`; user text only as text nodes; `innerHTML` only for
  the static `ICONS` SVGs. App text only through `tr()` / `trn()` (see Languages).
- No dependencies or CDN scripts (offline use). npm is reachable for fetching font files;
  GitHub raw downloads are not.
- SQL: policies use `(select auth.uid())` (evaluated once per query); every function sets
  `search_path`.
- Colors only through CSS variables (`--bg --fg --muted --line --soft --accent --on-accent`);
  new accents need a `:root[data-accent=…]` rule and `ACCENTS` / `SWATCH` entries.
- Touch targets ≥ 40px, respect `env(safe-area-inset-*)`. The viewport has
  `maximum-scale=1` so iOS doesn't zoom into inputs.

## Development workflow

| Task | How |
| --- | --- |
| Run locally | `python3 -m http.server 8765` from the repo root |
| Build / deps / lint | None |
| Test | `tests/run-all.sh` |

**Tests** (`tests/`): `start.sh` starts Postgres, rebuilds the `planner` test database from
every `supabase/*.sql` on top of `db/stub.sql` (stand-ins for Supabase auth / storage /
vault / pg_net / pg_cron) and `db/seed.sql` (users a@x, b@x, c@x, password `secret1`; alice
is friends with bob and carol; an alice↔bob chat), runs `mock-server.js` on :54321
(PostgREST + GoTrue + Storage + RPC + Realtime stand-in with real RLS; `Bearer service` =
service role) and the app on :8765. Suites: `sync`, `todos` (roll-over across days with a fake clock), `folders` (folder
sheet, + in a folder, drag between folders), `badge` (icon badge = unread only), `stopwatch` (start / pause / resume / stop, distance), `ties`, `study` (mode menu, note
types, review + undo, burying, leech, options, custom study, browse search + bulk, stats,
sync between phones + RLS, Anki import from `db/make-apkg.py`), `studycards` (formulas, note
types + styling, image occlusion drawn and imported, media cleanup), `desktop` (Desktop
Chrome: mouse, keyboard, window sizes), `storage`, `resilience` (offline, 2 minutes open: errors + memory,
sign-out cleanup), `motion`, `preview`, `shoot`,
`app-features` (push sign-up, instant chat, search, backups, clean-up, ping) and
`push-function` (the Edge Function in Node, decrypting real Web Push), `i18n` (every text
translated in every language, phone language picked up, Settings → Language, French plurals,
Android Back / install, no history on iPhone), `multiday` (events over several days: editor,
day parts, month band + overlap lane, one alert), `weekdays` (repeat on chosen weekdays). Write tests with
`helpers.js` (`phone`, `inApp`, `sql`, `check`, `filmProject`). **Add a test with each
feature and run the suite before pushing.** Also look at screenshots of UI changes
(iPhone 13, light and dark). `node tests/audit.js` (after `start.sh`) walks every screen
in light and dark: page / console errors, content wider than the screen, small tap targets,
screenshots in `tests/out/audit/`. `PW_DEVICE` (e.g. 'iPhone SE', 'iPhone SE (3rd gen)'),
`PW_TZ` (e.g. Asia/Seoul) and `PW_LOCALE` (e.g. ko-KR: the app then runs in Korean; tests find
buttons with `T('Save')` from helpers.js) rerun any test or the audit as another phone or language
(the audit then also lists visible words still in English; 'Pixel 7' = Android); small screens have their own CSS block (≤400px / ≤340px). Never create real accounts in the owner's Supabase project;
anon-key requests are safe checks.

## Deployment

GitHub Pages serves this branch's root (relative paths; `.nojekyll`). Supabase project
`rkpsjkssmfjuavdhayie` (free tier); all SQL files (including the `study-media` bucket) and the push function
are set up and verified. Push needs the `push` Edge Function (Verify JWT off) and four Vault secrets
(`push_url`, `push_secret`, `vapid_public`, `vapid_private`), given to the owner as one
paste from the git-excluded `.setup/`. **Never commit** the service_role key, the VAPID
private key or the push secret.

The service worker installs with `cache: 'reload'`, fetches with `cache: 'no-cache'` and
reloads once on `controllerchange`, so the owner only closes and reopens the app once.
**When you change any file the app loads, bump `CACHE` in `sw.js`** (currently
`planner-v118`) and keep `ASSETS` in sync with every file in `js/` and `fonts/`.

## Git

Work and push on the designated feature branch (`git push -u origin <branch>`); clear,
imperative, focused commits; no pull requests unless asked.

## Keeping this file current

Update it in the same change when you add files or tabs, change the data shape, tooling or
deployment. Keep it short: rules and how things work, not history. Only document what exists.
