import { initLayout, observeReveal } from '../components/layout.js?v=20261208b';
import { t, L } from '../core/i18n.js?v=20261208b';
import { api, getProducts } from '../core/api.js?v=20261208b';
import { cart } from '../core/cart.js?v=20261208b';
import { money, dayParts, time, duration } from '../core/format.js?v=20261208b';
import { esc, toast, icon } from '../core/ui.js?v=20261208b';
import { productCard, bindProductActions } from '../components/product-card.js?v=20261208b';

await initLayout();

const featuredEl = document.querySelector('[data-featured]');
const upcomingEl = document.querySelector('[data-upcoming]');
let products = [];
let sessions = [];
let workshops = [];

function renderFeatured() {
  const list = products.filter((p) => p.featured).slice(0, 4);
  featuredEl.innerHTML = list.map((p) => productCard(p)).join('');
}

function renderUpcoming() {
  const bookable = sessions.filter((s) => s.bookable).slice(0, 4);
  if (!bookable.length) {
    upcomingEl.innerHTML = `<li class="empty"><h3>${esc(t('home.upcoming.none'))}</h3><p class="muted">${esc(t('home.upcoming.noneText'))}</p></li>`;
    return;
  }
  upcomingEl.innerHTML = bookable.map((s) => {
    const w = workshops.find((x) => x.id === s.workshopId);
    const d = dayParts(s.date);
    const low = s.remaining <= 3;
    return `<li class="session-row">
      <span class="date-tile" aria-hidden="true"><small>${esc(d.weekday)}</small><b>${d.day}</b><small>${esc(d.month)}</small></span>
      <div class="session-row__main">
        <h3>${esc(L(w.name))}</h3>
        <p class="session-row__meta">${icon('clock')}<span>${esc(time(s.time))} · ${esc(duration(w.durationMinutes))}</span><span class="price">${money(s.priceFils)}</span></p>
      </div>
      <div class="session-row__cta">
        <span class="badge ${low ? 'badge--terracotta' : 'badge--turquoise'}">${esc(t('workshops.seatsLeft', { n: s.remaining }))}</span>
        <a class="btn btn--book btn--sm" href="/bookings?session=${encodeURIComponent(s.id)}#workshops">${esc(t('cta.bookNow'))}</a>
      </div>
    </li>`;
  }).join('');
}

bindProductActions(featuredEl, {
  onAdd(id) {
    cart.addProduct(id, 1, {});
    const p = products.find((x) => x.id === id);
    toast(t('cart.added', { name: L(p?.name) }), { action: { href: '/cart', label: t('cart.view') } });
  }
});

try {
  products = (await getProducts()).products;
  renderFeatured();
} catch { featuredEl.innerHTML = `<p class="notice notice--error">${esc(t('errors.loadFailed'))}</p>`; }

try {
  const data = await api('/api/workshops?days=21');
  sessions = data.sessions; workshops = data.workshops;
  renderUpcoming();
} catch { upcomingEl.innerHTML = `<li class="notice notice--error">${esc(t('errors.loadFailed'))}</li>`; }

document.addEventListener('langchange', () => { if (products.length) renderFeatured(); if (workshops.length) renderUpcoming(); });
observeReveal();

// Interactive "design your own tile" board
import('../components/mosaic-maker.js?v=20261208b').then(({ initMosaicMaker }) => initMosaicMaker(document.querySelector('[data-maker]')));
