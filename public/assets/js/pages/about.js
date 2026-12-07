import { initLayout } from '../components/layout.js?v=20261208b';
await initLayout();
// Colours of Bahrain: one swatch open at a time (tap on touch screens)
const sw = document.querySelector('[data-swatches]');
sw?.addEventListener('click', (e) => {
  const b = e.target.closest('.swatch-col'); if (!b) return;
  sw.querySelectorAll('.swatch-col').forEach((x) => x.classList.toggle('is-open', x === b));
});
sw?.addEventListener('pointerover', (e) => {
  const b = e.target.closest('.swatch-col'); if (!b || !matchMedia('(hover: hover)').matches) return;
  sw.querySelectorAll('.swatch-col').forEach((x) => x.classList.toggle('is-open', x === b));
});
