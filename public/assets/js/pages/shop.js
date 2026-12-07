import { initLayout } from '../components/layout.js?v=20261208b';
import { t, L, getLang } from '../core/i18n.js?v=20261208b';
import { api, getProducts, getSite } from '../core/api.js?v=20261208b';
import { cart, wishlist } from '../core/cart.js?v=20261208b';
import { money, duration } from '../core/format.js?v=20261208b';
import { esc, icon, media, toast, tileIcon, setLoading, showFieldErrors, errorMessage } from '../core/ui.js?v=20261208b';
import { productCard, bindProductActions } from '../components/product-card.js?v=20261208b';
import { bindTurn } from '../components/interactions.js?v=20261208b';

await initLayout();

const SIZES = ['small', 'medium', 'large'];
const THEMES = ['geometric', 'floral', 'calligraphy', 'animals', 'seascape', 'heritage', 'abstract'];
const COLOURS = { blue: '#16233F', turquoise: '#1C8C89', gold: '#B8913A', red: '#D4572F', pink: '#E7A0A6', neutral: '#E6DCC8', multicolour: 'conic-gradient(#1C8C89 0 25%, #E9A93A 0 50%, #D4572F 0 75%, #E7A0A6 0)' };
const PRICES = { u10: [0, 10], '10-30': [10, 30], '30-100': [30, 100], '100+': [100, Infinity] };
const ACCENT = { all: 'navy', large: 'gold', medium: 'terracotta', small: 'pink', kits: 'saffron', tiles: 'turquoise', tools: 'navy' };

const $ = (s) => document.querySelector(s);
const grid = $('[data-grid]');
let data = { products: [], categories: [] };
let site;

const state = { category: 'all', q: '', size: new Set(), theme: new Set(), colour: new Set(), price: new Set(), inStock: false, sort: 'featured' };

// ---------- URL state ----------
function readUrl() {
  const p = new URLSearchParams(location.search);
  state.category = p.get('category') || 'all';
  state.q = p.get('q') || '';
  for (const k of ['size', 'theme', 'colour', 'price']) state[k] = new Set((p.get(k) || '').split(',').filter(Boolean));
  state.inStock = p.get('instock') === '1';
  state.sort = p.get('sort') || 'featured';
  return p.get('product');
}
function writeUrl() {
  const p = new URLSearchParams();
  if (state.category !== 'all') p.set('category', state.category);
  if (state.q) p.set('q', state.q);
  for (const k of ['size', 'theme', 'colour', 'price']) if (state[k].size) p.set(k, [...state[k]].join(','));
  if (state.inStock) p.set('instock', '1');
  if (state.sort !== 'featured') p.set('sort', state.sort);
  history.replaceState(null, '', `/shop${p.toString() ? '?' + p : ''}`);
}

// ---------- Listing ----------
function renderCategoryNav() {
  const cats = [{ id: 'all' }, ...data.categories];
  $('[data-categories]').innerHTML = cats.map((c) => {
    const count = c.id === 'all' ? data.products.length : data.products.filter((p) => p.category === c.id).length;
    return `<button class="cat-tab" role="tab" type="button" data-cat="${c.id}" aria-selected="${state.category === c.id}" style="--accent:var(--${ACCENT[c.id]})">
      <span class="cat-tab__tile" aria-hidden="true"></span><span>${esc(t(`categories.${c.id}`))}</span><small>${count}</small></button>`;
  }).join('');
}

function renderFilterChips() {
  const chip = (group, value, label, extra = '') =>
    `<button type="button" class="chip" data-chip="${group}" data-value="${value}" aria-pressed="${state[group].has(value)}">${extra}${esc(label)}</button>`;
  document.querySelector('[data-filter="size"]').innerHTML = SIZES.map((s) => chip('size', s, t(`sizes.${s}`))).join('');
  document.querySelector('[data-filter="theme"]').innerHTML = THEMES.map((s) => chip('theme', s, t(`themes.${s}`))).join('');
  document.querySelector('[data-filter="colour"]').innerHTML = Object.entries(COLOURS).map(([k, c]) => chip('colour', k, t(`colours.${k}`), `<span class="swatch" style="background:${c}"></span>`)).join('');
  document.querySelector('[data-filter="price"]').innerHTML = Object.keys(PRICES).map((k) => chip('price', k, t(`prices.${k}`))).join('');
  document.querySelector('[data-filter-instock]').checked = state.inStock;
}

function matches(p) {
  if (state.category !== 'all' && p.category !== state.category) return false;
  if (state.size.size && !state.size.has(p.size)) return false;
  if (state.theme.size && !state.theme.has(p.theme)) return false;
  if (state.colour.size && !p.colours.some((c) => state.colour.has(c))) return false;
  if (state.price.size) {
    const bd = p.priceFils / 1000;
    if (![...state.price].some((k) => bd >= PRICES[k][0] && bd < PRICES[k][1])) return false;
  }
  if (state.inStock && !p.available) return false;
  if (state.q) {
    const hay = [p.name.en, p.name.ar, p.short.en, p.short.ar, t(`categories.${p.category}`), p.theme ? t(`themes.${p.theme}`) : ''].join(' ').toLowerCase();
    if (!state.q.toLowerCase().split(/\s+/).every((w) => hay.includes(w))) return false;
  }
  return true;
}

function sorted(list) {
  const arr = [...list];
  if (state.sort === 'price-asc') arr.sort((a, b) => a.priceFils - b.priceFils);
  if (state.sort === 'price-desc') arr.sort((a, b) => b.priceFils - a.priceFils);
  if (state.sort === 'name') arr.sort((a, b) => L(a.name).localeCompare(L(b.name), getLang()));
  if (state.sort === 'featured') arr.sort((a, b) => (b.featured - a.featured) || (b.available - a.available));
  return arr;
}

function renderGrid() {
  const list = sorted(data.products.filter(matches));
  $('[data-count]').textContent = t(list.length === 1 ? 'shop.countOne' : 'shop.count', { n: list.length });
  const activeCount = state.size.size + state.theme.size + state.colour.size + state.price.size + (state.inStock ? 1 : 0);
  const badge = $('[data-active-count]');
  badge.hidden = !activeCount; badge.textContent = activeCount;
  // active filter pills
  const pills = [];
  if (state.q) pills.push(['q', state.q, `“${state.q}”`]);
  for (const g of ['size', 'theme', 'colour', 'price']) for (const v of state[g]) pills.push([g, v, t(`${{ size: 'sizes', theme: 'themes', colour: 'colours', price: 'prices' }[g]}.${v}`)]);
  if (state.inStock) pills.push(['instock', '1', t('shop.filter.inStock')]);
  $('[data-active-filters]').innerHTML = pills.map(([g, v, label]) => `<button class="chip chip--remove" type="button" data-remove="${g}" data-value="${esc(v)}">${esc(label)} ${icon('close')}</button>`).join('');
  grid.innerHTML = list.length
    ? list.map((p) => productCard(p)).join('')
    : `<div class="empty" style="grid-column:1/-1">${tileIcon('search', 'turquoise')}<h3>${esc(t('shop.emptyTitle'))}</h3><p class="muted">${esc(t('shop.emptyText'))}</p><button class="btn btn--ghost btn--sm" type="button" data-clear-filters>${esc(t('shop.clear'))}</button></div>`;
}

function refreshList() { renderCategoryNav(); renderFilterChips(); renderGrid(); writeUrl(); }

function clearFilters() {
  for (const k of ['size', 'theme', 'colour', 'price']) state[k].clear();
  state.inStock = false; state.q = ''; $('#shop-q').value = '';
  refreshList();
}

function addToCart(id, qty = 1, options = {}) {
  const p = data.products.find((x) => x.id === id);
  if (!p?.available) return;
  cart.addProduct(id, qty, options);
  toast(t('cart.added', { name: L(p.name) }), { action: { href: '/cart', label: t('cart.view') } });
}

// ---------- Events: listing ----------
$('[data-categories]').addEventListener('click', (e) => {
  const b = e.target.closest('[data-cat]'); if (!b) return;
  state.category = b.dataset.cat; refreshList();
});
document.querySelector('[data-filters]').addEventListener('click', (e) => {
  const c = e.target.closest('[data-chip]'); if (!c) return;
  const set = state[c.dataset.chip];
  set.has(c.dataset.value) ? set.delete(c.dataset.value) : set.add(c.dataset.value);
  c.setAttribute('aria-pressed', String(set.has(c.dataset.value)));
  renderGrid(); writeUrl();
});
$('[data-filter-instock]').addEventListener('change', (e) => { state.inStock = e.target.checked; renderGrid(); writeUrl(); });
$('[data-sort]').addEventListener('change', (e) => { state.sort = e.target.value; renderGrid(); writeUrl(); });
let searchTimer;
$('#shop-q').addEventListener('input', (e) => { clearTimeout(searchTimer); searchTimer = setTimeout(() => { state.q = e.target.value.trim(); renderGrid(); writeUrl(); }, 160); });
$('[data-search]').addEventListener('submit', (e) => { e.preventDefault(); state.q = $('#shop-q').value.trim(); renderGrid(); writeUrl(); });
document.addEventListener('click', (e) => {
  if (e.target.closest('[data-clear-filters]')) clearFilters();
  const rm = e.target.closest('[data-remove]');
  if (rm) {
    const g = rm.dataset.remove;
    if (g === 'q') { state.q = ''; $('#shop-q').value = ''; } else if (g === 'instock') state.inStock = false; else state[g].delete(rm.dataset.value);
    refreshList();
  }
});
const filtersEl = $('[data-filters]');
$('[data-filters-open]').addEventListener('click', () => { filtersEl.classList.add('is-open'); document.body.style.overflow = 'hidden'; filtersEl.querySelector('button')?.focus(); });
filtersEl.querySelectorAll('[data-filters-close]').forEach((b) => b.addEventListener('click', () => { filtersEl.classList.remove('is-open'); document.body.style.overflow = ''; }));
bindProductActions(grid, { onAdd: (id) => addToCart(id) });

// ---------- Product detail ----------
const detailEl = $('[data-product-detail]');
let current = null;

function parseDims(str) {
  const m = String(str || '').match(/(\d+)\s*×\s*(\d+)\s*cm/);
  if (m) return { w: +m[1], h: +m[2] };
  const r = String(str || '').match(/Ø\s*(\d+)\s*cm/);
  return r ? { w: +r[1], h: +r[1], round: true } : null;
}

function stars(n) { return `<span class="stars" aria-label="${n}/5">${'★'.repeat(n)}<span class="stars__off">${'★'.repeat(5 - n)}</span></span>`; }

function renderDetail() {
  if (!current) return;
  const { product: p, related, reviews, workshop } = current;
  $('[data-crumb-category]').textContent = t(`categories.${p.category}`);
  const accent = ACCENT[p.category];
  const dims = parseDims(p.dimensions);
  const options = (p.options || []).map((o) => `
    <fieldset class="option-group"><legend>${esc(t(`product.options.${o.key}`))}</legend>
      <div class="option-chips">${o.values.map((v, i) => `<label class="option-chip"><input type="radio" name="opt-${o.key}" value="${esc(v.id)}" ${i === 0 ? 'checked' : ''}><span>${esc(L(v.label))}${v.priceDelta ? ` <small>+${money(Math.round(v.priceDelta * 1000))}</small>` : ''}</span></label>`).join('')}</div>
    </fieldset>`).join('');
  const kitNote = p.category === 'kits' ? `<li>${icon('gift')}<span>${esc(t(`product.kitAge.${p.kitAge || 'adults'}`))}</span></li>` : '';
  const stockText = !p.available ? t('shop.soldOut') : p.stock === null ? t('product.madeToOrder') : p.stock <= 3 ? t('shop.onlyLeft', { n: p.stock }) : t('product.inStock');
  detailEl.innerHTML = `
  <section class="section section--tight product-detail" style="--accent:var(--${accent})">
    <div class="container product-detail__grid">
      <div class="product-gallery">
        <div class="product-gallery__main turn" data-turn tabindex="0" aria-label="${esc(t('product.turnAria'))}">
          <div class="turn__inner">
            <div class="turn__face turn__front" data-zoom>${media(p.image, { ratio: '1 / 1', accent, zoom: true, label: t('ph.product') })}</div>
            <div class="turn__face turn__back"><div><span class="brand__mark" aria-hidden="true">${'<i></i>'.repeat(16)}</span><p>${esc(t('product.back.title'))}</p><small>${esc(t('product.back.sub'))}</small></div></div>
          </div>
          <button class="icon-btn turn__btn" type="button" data-turn-btn aria-label="${esc(t('product.turn'))}">${icon('cube')}</button>
        </div>
        <div class="product-gallery__thumbs">${[1, 2, 3].map((i) => `<button type="button" class="thumb ${i === 1 ? 'is-active' : ''}" aria-label="${esc(t('product.image', { n: i }))}">${media(`${p.image}.${i}`, { ratio: '1 / 1', accent, label: String(i) })}</button>`).join('')}</div>
        <p class="small muted product-gallery__hint">${icon('search')} ${esc(t('product.zoomHint'))}</p>
      </div>
      <div class="product-info">
        <span class="eyebrow">${esc(t(`categories.${p.category}`))}</span>
        <h1>${esc(L(p.name))}</h1>
        <p class="product-info__price"><span class="price">${money(p.priceFils)}</span><span class="badge ${p.available ? 'badge--turquoise' : 'badge--navy'}">${esc(stockText)}</span></p>
        <p class="lede">${esc(L(p.description))}</p>
        ${p.sample ? `<p class="small muted">${esc(t('product.sampleNote'))}</p>` : ''}
        <form class="product-form" data-product-form>
          ${options}
          <div class="product-form__row">
            <div class="stepper" data-qty>
              <button type="button" data-step="-1" aria-label="${esc(t('cart.decrease'))}">−</button>
              <output aria-live="polite">1</output>
              <button type="button" data-step="1" aria-label="${esc(t('cart.increase'))}">+</button>
            </div>
            <button class="btn btn--shop product-form__add" type="submit" ${p.available ? '' : 'disabled'}>${icon('cart')}<span>${esc(p.available ? t('shop.addToCart') : t('shop.soldOut'))}</span></button>
            <button class="icon-btn product-form__wish" type="button" data-wish="${esc(p.id)}" aria-pressed="${wishlist.has(p.id)}" aria-label="${esc(t('shop.addToWishlist'))}">${icon('heart')}</button>
          </div>
        </form>
        ${dims ? `<button class="room-btn" type="button" data-room>${tileIcon('cube', 'navy', 'sm')}<span><b>${esc(t('product.room.button'))}</b><small>${esc(t('product.room.sub'))}</small></span></button>` : ''}
        <ul class="product-facts">
          ${p.dimensions ? `<li>${icon('tile')}<span>${esc(t('product.dimensions'))}: <b dir="ltr">${esc(p.dimensions)}</b></span></li>` : ''}
          ${kitNote}
          <li>${icon('truck')}<span>${esc(L(site.store.delivery.estimate))} · ${esc(t('product.deliveryFee', { fee: money(site.store.delivery.feeFils), free: money(site.store.delivery.freeOverFils) }))}</span></li>
          <li>${icon('store')}<span>${esc(L(site.store.collection))}</span></li>
          <li>${icon('gift')}<span>${esc(t('product.giftWrap', { fee: money(site.store.giftWrapFils) }))}</span></li>
        </ul>
      </div>
    </div>
  </section>

  <section class="section section--paper product-more" style="--accent:var(--${accent})">
    <div class="container product-more__grid">
      <div>
        <h2 class="h3">${esc(t('product.reviews.title'))}</h2>
        <div class="reviews">${reviews.length ? reviews.map((r) => `<article class="review">${stars(r.rating)}<p>${esc(r.body)}</p><span class="small muted">— ${esc(r.author)}</span></article>`).join('')
          : `<p class="muted">${esc(t('product.reviews.none'))}</p>`}</div>
        <details class="review-form-wrap"><summary class="btn btn--ghost btn--sm">${esc(t('product.reviews.write'))}</summary>
          <form class="review-form form-grid" data-review-form novalidate>
            <div class="field" data-field="author"><label for="rv-name">${esc(t('form.name'))}</label><input class="input" id="rv-name" name="author" required minlength="2" maxlength="60"><p class="field__error"></p></div>
            <div class="field" data-field="rating"><label for="rv-rating">${esc(t('product.reviews.rating'))}</label><select class="select" id="rv-rating" name="rating" required>${[5, 4, 3, 2, 1].map((n) => `<option value="${n}">${'★'.repeat(n)}</option>`).join('')}</select><p class="field__error"></p></div>
            <div class="field span-2" data-field="body"><label for="rv-body">${esc(t('product.reviews.body'))}</label><textarea class="textarea" id="rv-body" name="body" required minlength="10" maxlength="1000"></textarea><p class="field__error"></p></div>
            <div class="span-2"><button class="btn btn--shop btn--sm" type="submit">${esc(t('product.reviews.submit'))}</button> <span class="small muted">${esc(t('product.reviews.moderated'))}</span></div>
          </form>
        </details>
      </div>
      <aside class="workshop-suggest">
        ${tileIcon('palette', 'terracotta')}
        <h3>${esc(t('product.suggest.title'))}</h3>
        <p>${esc(t('product.suggest.text', { name: L(workshop.name), price: money(Math.round(workshop.price * 1000)) }))}</p>
        <a class="btn btn--book btn--sm" href="/bookings#workshops">${esc(t('product.suggest.cta'))}</a>
      </aside>
    </div>
  </section>

  <section class="section related" style="--accent:var(--${accent})">
    <div class="container">
      <div class="section-head"><div><span class="eyebrow">${esc(t('product.related.eyebrow'))}</span><h2 class="h3">${esc(t('product.related.title'))}</h2></div></div>
      <div class="product-grid product-grid--featured" data-related>${related.map((r) => productCard(r, { compact: true })).join('')}</div>
    </div>
  </section>`;
  bindDetail();
}

function bindDetail() {
  const form = detailEl.querySelector('[data-product-form]');
  const out = form.querySelector('output');
  let qty = 1;
  const max = current.product.stock === null ? 20 : Math.min(20, current.product.stock);
  const syncQty = () => {
    out.textContent = qty;
    form.querySelector('[data-step="-1"]').disabled = qty <= 1;
    form.querySelector('[data-step="1"]').disabled = qty >= max;
  };
  syncQty();
  form.addEventListener('click', (e) => {
    const s = e.target.closest('[data-step]'); if (s) { qty = Math.max(1, Math.min(max, qty + Number(s.dataset.step))); syncQty(); }
    const w = e.target.closest('[data-wish]'); if (w) w.setAttribute('aria-pressed', String(wishlist.toggle(w.dataset.wish)));
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const options = {};
    for (const o of current.product.options || []) options[o.key] = form.querySelector(`input[name="opt-${o.key}"]:checked`)?.value;
    addToCart(current.product.id, qty, options);
  });
  // zoom
  const zoomEl = detailEl.querySelector('[data-zoom] .ph');
  zoomEl?.addEventListener('click', () => zoomEl.classList.toggle('is-zoomed'));
  zoomEl?.addEventListener('mousemove', (e) => {
    const img = zoomEl.querySelector('img'); if (!img || !zoomEl.classList.contains('is-zoomed')) return;
    const r = zoomEl.getBoundingClientRect();
    img.style.transformOrigin = `${((e.clientX - r.left) / r.width) * 100}% ${((e.clientY - r.top) / r.height) * 100}%`;
  });
  detailEl.querySelectorAll('.thumb').forEach((b) => b.addEventListener('click', () => {
    detailEl.querySelectorAll('.thumb').forEach((x) => x.classList.toggle('is-active', x === b));
  }));
  bindTurn(detailEl.querySelector('[data-turn]'));
  detailEl.querySelector('[data-room]')?.addEventListener('click', openRoom);
  bindProductActions(detailEl.querySelector('[data-related]'), { onAdd: (id) => addToCart(id) });
  const rf = detailEl.querySelector('[data-review-form]');
  rf.addEventListener('submit', async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(rf));
    body.rating = Number(body.rating);
    const errs = {};
    if ((body.author || '').trim().length < 2) errs.author = 'too_short';
    if ((body.body || '').trim().length < 10) errs.body = 'too_short';
    if (showFieldErrors(rf, errs)) return;
    const btn = rf.querySelector('button[type=submit]');
    setLoading(btn, true);
    try {
      await api(`/api/products/${encodeURIComponent(current.product.slug)}/reviews`, { method: 'POST', body });
      rf.reset(); rf.closest('details').open = false;
      toast(t('product.reviews.thanks'));
    } catch (err) { if (err.details?.fields) showFieldErrors(rf, err.details.fields); else toast(errorMessage(err), { type: 'error' }); }
    finally { setLoading(btn, false); }
  });
}

function openRoom() {
  const dims = parseDims(current.product.dimensions);
  const modal = $('[data-room-modal]');
  const WALL_W = 320; const WALL_H = 220; // cm
  const pct = (cm, total) => `${(cm / total) * 100}%`;
  const artBottom = 85 + 25; // sofa back height + gap
  $('[data-room-preview]').innerHTML = `
    <div class="room" style="aspect-ratio:${WALL_W}/${WALL_H}">
      <div class="room__art ${dims.round ? 'is-round' : ''}" style="width:${pct(dims.w, WALL_W)};height:${pct(dims.h, WALL_H)};bottom:${pct(artBottom, WALL_H)}">${media(current.product.image, { ratio: 'auto', accent: ACCENT[current.product.category], label: ' ' })}</div>
      <div class="room__sofa" style="width:${pct(200, WALL_W)};height:${pct(85, WALL_H)}"></div>
      <div class="room__floor"></div>
    </div>
    <p class="small muted" style="margin-top:.8rem">${esc(t('product.room.caption', { size: current.product.dimensions }))}</p>`;
  modal.showModal();
}
$('[data-room-modal]').addEventListener('click', (e) => { if (e.target.closest('[data-close-modal]') || e.target === e.currentTarget) e.currentTarget.close(); });

async function showProduct(slug, push = false) {
  document.querySelector('[data-view="list"]').hidden = true;
  document.querySelector('[data-view="product"]').hidden = false;
  detailEl.innerHTML = `<div class="container section--tight"><div class="skeleton" style="height:520px"></div></div>`;
  if (push) history.pushState({ product: slug }, '', `/shop?product=${encodeURIComponent(slug)}`);
  window.scrollTo({ top: 0 });
  try {
    current = await api(`/api/products/${encodeURIComponent(slug)}`);
    document.title = `${L(current.product.name)} · ${t('brand.name')}`;
    renderDetail();
  } catch {
    detailEl.innerHTML = `<div class="container section"><div class="empty">${tileIcon('search', 'terracotta')}<h3>${esc(t('product.notFound'))}</h3><a class="btn btn--shop" href="/shop">${esc(t('shop.back'))}</a></div></div>`;
  }
}

function showList() {
  current = null;
  document.querySelector('[data-view="list"]').hidden = false;
  document.querySelector('[data-view="product"]').hidden = true;
  document.title = `${t('shop.metaTitle')} · ${t('brand.name')}`;
  refreshList();
}

// Intercept product links for an app-like transition (links still work without JS)
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href^="/shop?product="]');
  if (!a || e.metaKey || e.ctrlKey) return;
  e.preventDefault();
  showProduct(new URL(a.href).searchParams.get('product'), true);
});
$('[data-back]').addEventListener('click', (e) => {
  e.preventDefault();
  if (history.state?.product) history.back(); else { history.replaceState(null, '', '/shop'); showList(); }
});
window.addEventListener('popstate', () => { const slug = readUrl(); slug ? showProduct(slug) : showList(); });

document.addEventListener('langchange', () => { if (current) renderDetail(); else if (data.products.length) refreshList(); });

// ---------- Boot ----------
const initialSlug = readUrl();
$('#shop-q').value = state.q;
$('[data-sort]').value = state.sort;
try {
  [data, site] = await Promise.all([getProducts(), getSite()]);
  if (initialSlug) showProduct(initialSlug); else refreshList();
} catch {
  grid.innerHTML = `<div class="notice notice--error" style="grid-column:1/-1">${esc(t('errors.loadFailed'))}</div>`;
}
