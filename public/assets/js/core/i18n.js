// Translation system. English is the default; Arabic switches the whole page to RTL.
// Static text uses data-i18n="key"; attributes use data-i18n-attr="placeholder:key,aria-label:key".
// Dynamic text uses t('key', { vars }). Language changes never touch the cart or booking state.
const STORAGE_KEY = 'mh.lang';
const dictionaries = {};
let lang = 'en';

export const getLang = () => lang;
export const isRtl = () => lang === 'ar';

function lookup(dict, key) {
  return key.split('.').reduce((o, k) => (o && o[k] !== undefined ? o[k] : undefined), dict);
}

export function t(key, vars = {}) {
  let s = lookup(dictionaries[lang], key);
  if (s === undefined) s = lookup(dictionaries.en, key);
  if (s === undefined) return key;
  if (typeof s !== 'string') return s;
  return s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? vars[k] : `{${k}}`));
}

/** Pick the right language from a bilingual data object: { en, ar } */
export const L = (obj) => (obj && typeof obj === 'object' ? (obj[lang] ?? obj.en ?? '') : obj ?? '');

async function load(code) {
  if (dictionaries[code]) return;
  const res = await fetch(`/assets/i18n/${code}.json`, { cache: 'no-cache' });
  dictionaries[code] = await res.json();
}

export function applyTranslations(root = document) {
  root.querySelectorAll('[data-i18n]').forEach((el) => {
    const v = t(el.dataset.i18n);
    if (typeof v === 'string') el.textContent = v;
  });
  root.querySelectorAll('[data-i18n-html]').forEach((el) => { el.innerHTML = t(el.dataset.i18nHtml); }); // trusted dictionary only
  root.querySelectorAll('[data-i18n-attr]').forEach((el) => {
    for (const pair of el.dataset.i18nAttr.split(',')) {
      const [attr, key] = pair.split(':').map((s) => s.trim());
      el.setAttribute(attr, t(key));
    }
  });
}

export async function setLang(code, { persist = true } = {}) {
  if (!['en', 'ar'].includes(code)) code = 'en';
  await Promise.all([load('en'), load(code)]);
  lang = code;
  if (persist) try { localStorage.setItem(STORAGE_KEY, code); } catch { /* storage unavailable */ }
  document.documentElement.lang = code;
  document.documentElement.dir = code === 'ar' ? 'rtl' : 'ltr';
  applyTranslations();
  const titleKey = document.body?.dataset.titleKey;
  if (titleKey) document.title = `${t(titleKey)} · ${t('brand.name')}`;
  document.dispatchEvent(new CustomEvent('langchange', { detail: { lang: code } }));
}

export async function initI18n() {
  let code = 'en';
  try { code = new URLSearchParams(location.search).get('lang') || localStorage.getItem(STORAGE_KEY) || 'en'; } catch { /* ignore */ }
  await setLang(code, { persist: false });
}
