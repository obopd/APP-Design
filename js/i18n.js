// The app's words in the chosen language. Code is written in English, which is also the
// fallback: tr('Delete deck'), tr('Added {0} cards', n). Plurals: trn(n, 'One card', '{0} cards').
// (Named tr / trn because the code uses `t` for other things.)
// Each language file (js/lang/<code>.js) maps the English text to its own natural wording.
// The choice is per device (planner.lang); 'auto' follows the phone's language.
const KEY = 'planner.lang';
export const LANGS = [['en', 'English'], ['ko', '한국어'], ['ja', '日本語'], ['zh', '简体中文'], ['es', 'Español'], ['fr', 'Français']];
const CODES = LANGS.map(([c]) => c);
const store = typeof localStorage !== 'undefined' ? localStorage : null;
const nav = typeof navigator !== 'undefined' ? navigator : { languages: ['en'] };

export const langSetting = () => store?.getItem(KEY) || 'auto';
function choose() {
  const saved = langSetting();
  if (CODES.includes(saved)) return saved;
  for (const l of nav.languages || [nav.language || 'en']) {
    const c = String(l).toLowerCase().split('-')[0];
    if (CODES.includes(c)) return c;
  }
  return 'en';
}
export const lang = choose();
// Dates and numbers: the phone's own region when it speaks this language (en-GB, es-MX…).
const REGION = { en: 'en-US', ko: 'ko-KR', ja: 'ja-JP', zh: 'zh-CN', es: 'es-ES', fr: 'fr-FR' };
const phone = (nav.languages || []).find((l) => String(l).toLowerCase().startsWith(lang));
export const locale = phone || REGION[lang];

let dict = {};
if (lang !== 'en') {
  try { dict = (await import(`./lang/${lang}.js`)).default; } catch { dict = {}; }
}
if (typeof document !== 'undefined') document.documentElement.lang = lang;

/**
 * Text in the chosen language; {0}, {1}… are filled with the extra arguments. A word that
 * means different things in different places carries a context after "|" ('Due|study'),
 * which English never shows.
 */
export function tr(text, ...args) {
  const s = dict[text] ?? text.replace(/\|[^|]*$/, '');
  return args.length ? s.replace(/\{(\d+)\}/g, (m, i) => (args[i] ?? '')) : s;
}
/** Singular / plural: trn(3, 'One card', '{0} cards') → "3 cards". */
export function trn(n, one, many, ...args) {
  const single = lang === 'fr' ? Math.abs(n) < 2 : Math.abs(n) === 1;
  return tr(single ? one : many, n, ...args);
}
/** Change the language (the app reloads to redraw everything in it). */
export function setLang(code) {
  if (code === 'auto') store?.removeItem(KEY); else store?.setItem(KEY, code);
  location.reload();
}
