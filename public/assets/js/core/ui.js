import { t } from './i18n.js?v=20261208b';
import { IMAGES } from '../data/images.js?v=20261208b';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const icon = (name, cls = '') => `<svg class="${cls}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
export const tileIcon = (name, accent = 'turquoise', size = '') =>
  `<span class="tile-icon ${size ? 'tile-icon--' + size : ''} ${['pink', 'saffron'].includes(accent) ? 'tile-icon--' + accent : ''}" style="--accent:var(--${accent})">${icon(name)}</span>`;

/**
 * Image placeholder or real image, looked up in the central registry (data/images.js).
 * @param {string} key  e.g. 'product.little-dhow'
 */
export function media(key, { ratio, label, accent, zoom = false, alt = '' } = {}) {
  const entry = IMAGES[key] || {};
  const r = ratio || entry.ratio || '4 / 5';
  const style = `--ratio:${r};${accent ? `--accent:var(--${accent});` : ''}`;
  if (entry.src) {
    return `<div class="ph ph--has-img ${zoom ? 'ph--zoom' : ''}" style="${style}"><img src="${esc(entry.src)}" alt="${esc(alt || entry.alt || '')}" loading="lazy" decoding="async"></div>`;
  }
  return `<div class="ph ${zoom ? 'ph--zoom' : ''}" style="${style}" role="img" aria-label="${esc(t('ph.aria'))}"><span class="ph__label">${esc(label || t(entry.labelKey || 'ph.photo'))}</span></div>`;
}

/** Fill static placeholders in HTML: <div data-media="home.hero" data-label-key="ph.studio"></div> */
export function hydrateMedia(root = document) {
  root.querySelectorAll('[data-media]').forEach((el) => {
    el.outerHTML = media(el.dataset.media, {
      ratio: el.dataset.ratio, accent: el.dataset.accent,
      label: el.dataset.labelKey ? t(el.dataset.labelKey) : undefined
    });
  });
}

export function toast(message, { type = 'info', action } = {}) {
  const host = document.querySelector('[data-toasts]');
  if (!host) return;
  const el = document.createElement('div');
  el.className = `toast ${type === 'error' ? 'toast--error' : ''}`;
  el.setAttribute('role', type === 'error' ? 'alert' : 'status');
  el.innerHTML = `${type === 'error' ? tileIcon('info', 'saffron') : tileIcon('check', 'turquoise')}<span style="flex:1">${esc(message)}</span>${action ? `<a href="${esc(action.href)}">${esc(action.label)}</a>` : ''}`;
  host.appendChild(el);
  setTimeout(() => { el.style.transition = 'opacity .3s'; el.style.opacity = '0'; setTimeout(() => el.remove(), 320); }, 4200);
}

export function setLoading(button, loading) {
  if (!button) return;
  if (loading) {
    button.dataset.label = button.innerHTML;
    button.disabled = true;
    button.innerHTML = `<span class="spinner" aria-hidden="true"></span><span>${esc(t('common.loading'))}</span>`;
  } else if (button.dataset.label) {
    button.disabled = false;
    button.innerHTML = button.dataset.label;
  }
}

/** Show server/client field errors beside inputs: <div class="field" data-field="email">…<p class="field__error"></p></div> */
export function showFieldErrors(form, fields = {}) {
  form.querySelectorAll('.field').forEach((f) => { f.classList.remove('has-error'); const e = f.querySelector('.field__error'); if (e) e.textContent = ''; });
  let first;
  for (const [name, code] of Object.entries(fields)) {
    const f = form.querySelector(`[data-field="${CSS.escape(name)}"]`);
    if (!f) continue;
    f.classList.add('has-error');
    const e = f.querySelector('.field__error');
    if (e) e.textContent = t(`errors.${code}`);
    first ||= f.querySelector('input, select, textarea');
  }
  first?.focus();
  return Object.keys(fields).length > 0;
}

/** Client-side validation mirroring the server rules (the server always re-validates). */
export function validateForm(form) {
  const errors = {};
  form.querySelectorAll('[data-field]').forEach((f) => {
    if (f.closest('[hidden]')) return;
    const input = f.querySelector('input, select, textarea');
    if (!input || input.disabled) return;
    const v = (input.value || '').trim();
    if (input.required && !v) errors[f.dataset.field] = 'required';
    else if (v && input.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) errors[f.dataset.field] = 'invalid_email';
    else if (v && input.type === 'tel' && !/^\+?\d{8,15}$/.test(v.replace(/[^\d+]/g, ''))) errors[f.dataset.field] = 'invalid_phone';
    else if (v && input.minLength > 0 && v.length < input.minLength) errors[f.dataset.field] = 'too_short';
  });
  return errors;
}

export function errorMessage(err) {
  const key = `errors.${err?.code}`;
  const msg = t(key);
  return msg !== key ? msg : (err?.message || t('errors.generic'));
}
