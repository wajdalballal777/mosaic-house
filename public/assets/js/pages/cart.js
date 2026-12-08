// Cart → Checkout → Payment → Confirmation, as one connected flow on one page.
import { initLayout } from '../components/layout.js?v=20261208b';
import { t, L, getLang } from '../core/i18n.js?v=20261208b';
import { api, getSite } from '../core/api.js?v=20261208b';
import { cart } from '../core/cart.js?v=20261208b';
import { money, dateLong, time, duration } from '../core/format.js?v=20261208b';
import { esc, icon, media, toast, tileIcon, setLoading, showFieldErrors, validateForm, errorMessage } from '../core/ui.js?v=20261208b';

await initLayout();
const $ = (s, r = document) => r.querySelector(s);
const params = new URLSearchParams(location.search);
let site = null;
try { site = await getSite(); } catch { /* handled below */ }
let lastQuote = null;
let me = null;

const ACCENT = { large: 'gold', medium: 'terracotta', small: 'pink', kits: 'saffron', tiles: 'turquoise', tools: 'navy' };

// ------------------------------------------------------------------ view switching
function show(view) {
  document.querySelectorAll('[data-view]').forEach((v) => { v.hidden = v.dataset.view !== view; });
  const order = ['cart', 'checkout', 'payment', 'confirmation'];
  const idx = order.indexOf(view);
  document.querySelectorAll('[data-flow]').forEach((li) => {
    const i = order.indexOf(li.dataset.flow);
    li.classList.toggle('is-done', i < idx);
    li.classList.toggle('is-current', i === idx);
  });
  // Focused checkout: no main menu (presentation slide 09)
  $('#site-header').classList.toggle('site-header--focus', view !== 'cart');
  document.body.classList.toggle('page-checkout', view !== 'cart');
  window.scrollTo({ top: 0 });
}

// ------------------------------------------------------------------ shared summary
function totalsRows(q, { compact = false } = {}) {
  const tt = q.totals;
  const rows = [];
  if (tt.productsFils) rows.push([t('summary.products'), money(tt.productsFils)]);
  if (tt.bookingsFils) rows.push([t('summary.bookings'), money(tt.bookingsFils)]);
  if (tt.discountFils) rows.push([`${t('summary.discount')}${q.promo ? ` (${q.promo.code})` : ''}`, `− ${money(tt.discountFils)}`]);
  if (q.fulfilment === 'delivery') rows.push([t('summary.delivery'), tt.deliveryFils ? money(tt.deliveryFils) : t('summary.free')]);
  if (q.fulfilment === 'collection') rows.push([t('summary.collection'), t('summary.free')]);
  if (tt.giftWrapFils) rows.push([t('summary.giftWrap'), money(tt.giftWrapFils)]);
  rows.push([L(tt.vatLabel), money(tt.vatFils)]);
  return `<dl class="summary-rows">${rows.map(([a, b]) => `<div><dt>${esc(a)}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl>
    <div class="summary-total"><span>${esc(t('summary.total'))}</span><strong>${money(tt.totalFils)}</strong></div>
    ${compact ? '' : `<p class="small muted" style="margin:.4rem 0 0">${esc(t(tt.vatIncluded ? 'summary.vatIncludedNote' : 'summary.vatAddedNote'))}</p>`}`;
}

function lineTitle(l) {
  if (l.type === 'product') return L(l.name);
  return L(l.name);
}

// ------------------------------------------------------------------ CART VIEW
const linesEl = $('[data-cart-lines]');
const sumEl = $('[data-cart-summary]');

function issueText(issue) {
  if (issue.code === 'qty_reduced') return t('errors.qty_reduced', { n: issue.available });
  return t(`errors.${issue.code}`);
}

function renderCart(q) {
  const state = cart.get();
  if (!state.items.length) {
    linesEl.innerHTML = `<div class="empty">${tileIcon('cart', 'turquoise')}<h3>${esc(t('cart.emptyTitle'))}</h3><p class="muted">${esc(t('cart.emptyText'))}</p>
      <div class="hero__ctas" style="justify-content:center"><a class="btn btn--shop" href="/shop">${esc(t('home.hero.shop'))}</a><a class="btn btn--book" href="/bookings">${esc(t('cta.bookNow'))}</a></div></div>`;
    sumEl.hidden = true;
    return;
  }
  sumEl.hidden = false;
  const issuesByKey = Object.groupBy ? Object.groupBy(q.issues, (i) => i.key) : q.issues.reduce((a, i) => ((a[i.key] ||= []).push(i), a), {});
  const products = q.lines.filter((l) => l.type === 'product');
  const bookings = q.lines.filter((l) => l.type !== 'product');
  const brokenKeys = new Set(q.issues.map((i) => i.key));
  const orphans = state.items.filter((i) => brokenKeys.has(i.key) && !q.lines.find((l) => l.key === i.key));

  const productHtml = products.map((l) => `
    <li class="cart-line" data-key="${esc(l.key)}">
      <a class="cart-line__media" href="/shop?product=${encodeURIComponent(l.productId)}">${media(l.image, { ratio: '1 / 1', accent: ACCENT[l.category], label: ' ' })}</a>
      <div class="cart-line__info">
        <span class="cart-line__cat">${esc(t(`categories.${l.category}`))}</span>
        <h3><a href="/shop?product=${encodeURIComponent(l.productId)}">${esc(lineTitle(l))}</a></h3>
        ${Object.values(l.options || {}).map((o) => `<span class="small muted">${esc(L(o.label))}</span>`).join(' · ')}
        <span class="small muted">${money(l.unitFils)} ${esc(t('cart.each'))}</span>
        ${(issuesByKey[l.key] || []).map((i) => `<span class="line-issue">${icon('info')}${esc(issueText(i))}</span>`).join('')}
      </div>
      <div class="cart-line__qty">
        <div class="stepper"><button type="button" data-qty="-1" ${l.qty <= 1 ? 'disabled' : ''} aria-label="${esc(t('cart.decrease'))}">−</button><output>${l.qty}</output><button type="button" data-qty="1" aria-label="${esc(t('cart.increase'))}">+</button></div>
      </div>
      <div class="cart-line__total"><span class="price">${money(l.totalFils)}</span>
        <button class="icon-btn" type="button" data-remove aria-label="${esc(t('cart.remove'))}">${icon('trash')}</button></div>
    </li>`).join('');

  const bookingHtml = bookings.map((l) => {
    const isWs = l.type === 'workshop';
    const mins = l.holdExpiresAt ? Math.max(0, Math.round((l.holdExpiresAt - Date.now()) / 60000)) : 0;
    return `
    <li class="cart-line cart-line--booking" data-key="${esc(l.key)}">
      <span class="cart-line__media cart-line__media--tile" style="--accent:var(--${isWs ? 'terracotta' : 'saffron'})">${tileIcon(isWs ? 'clock' : 'table', isWs ? 'terracotta' : 'saffron')}</span>
      <div class="cart-line__info">
        <span class="cart-line__cat">${esc(t(isWs ? 'cart.workshopBooking' : 'cart.tableBooking'))}</span>
        <h3>${esc(lineTitle(l))}</h3>
        <span class="booking-when">${icon('calendar')}${esc(dateLong(l.date))} · ${esc(time(l.time))} · ${esc(duration(l.durationMinutes))}</span>
        <span class="booking-when">${icon('users')}${esc(t(l.guests === 1 ? 'table.guestOne' : 'table.guestsN', { n: l.guests }))} × ${money(l.unitFils)}</span>
        ${l.holdStatus === 'held'
          ? `<span class="hold-note">${icon('lock')}${esc(t('cart.heldFor', { n: mins }))}</span>`
          : `<span class="hold-note hold-note--expired">${icon('info')}${esc(t('cart.holdExpired'))}</span>`}
        ${(issuesByKey[l.key] || []).map((i) => `<span class="line-issue">${icon('info')}${esc(issueText(i))}</span>`).join('')}
      </div>
      <div class="cart-line__qty"><a class="btn btn--ghost btn--sm" href="/bookings?edit=${encodeURIComponent(l.key)}">${icon('edit')}<span>${esc(t('cart.edit'))}</span></a></div>
      <div class="cart-line__total"><span class="price">${money(l.totalFils)}</span>
        <button class="icon-btn" type="button" data-remove aria-label="${esc(t('cart.remove'))}">${icon('trash')}</button></div>
    </li>`;
  }).join('');

  const orphanHtml = orphans.map((i) => `<li class="cart-line cart-line--gone" data-key="${esc(i.key)}"><div class="cart-line__info" style="grid-column:1/4"><span class="line-issue">${icon('info')}${esc(issueText(q.issues.find((x) => x.key === i.key)))}</span></div><div class="cart-line__total"><button class="btn btn--ghost btn--sm" type="button" data-remove>${esc(t('cart.remove'))}</button></div></li>`).join('');

  linesEl.innerHTML = `
    ${products.length ? `<h2 class="cart-group">${tileIcon('search', 'turquoise', 'sm')}<span>${esc(t('cart.groupProducts'))}</span></h2><ul class="cart-lines">${productHtml}</ul>` : ''}
    ${bookings.length ? `<h2 class="cart-group">${tileIcon('calendar', 'saffron', 'sm')}<span>${esc(t('cart.groupBookings'))}</span></h2><ul class="cart-lines">${bookingHtml}</ul>` : ''}
    ${orphans.length ? `<ul class="cart-lines">${orphanHtml}</ul>` : ''}`;

  const hasProducts = products.length > 0;
  const promoIssue = q.issues.find((i) => i.key === 'promo');
  const freeLeft = q.totals.freeDeliveryOverFils - q.totals.productsFils;
  sumEl.innerHTML = `
    <h3>${esc(t('summary.orderSummary'))}</h3>
    ${hasProducts ? `
      <div class="seg seg--sm" role="radiogroup" aria-label="${esc(t('checkout.fulfilment.title'))}">
        <label><input type="radio" name="cart-fulfilment" value="delivery" ${q.fulfilment === 'delivery' ? 'checked' : ''}><span>${esc(t('checkout.fulfilment.delivery'))}</span></label>
        <label><input type="radio" name="cart-fulfilment" value="collection" ${q.fulfilment === 'collection' ? 'checked' : ''}><span>${esc(t('checkout.fulfilment.collectionShort'))}</span></label>
      </div>
      ${q.fulfilment === 'delivery' && freeLeft > 0 ? `<p class="free-delivery small">${icon('truck')}${esc(t('cart.freeDeliveryLeft', { amount: money(freeLeft) }))}</p>` : ''}
      <label class="check gift"><input type="checkbox" data-gift ${state.giftWrap ? 'checked' : ''}><span>${icon('gift')} ${esc(t('cart.giftWrap', { fee: money(site?.store.giftWrapFils || 0) }))}</span></label>` : ''}
    <form class="promo" data-promo>
      <label class="visually-hidden" for="promo">${esc(t('cart.promo'))}</label>
      <input class="input" id="promo" name="promo" value="${esc(state.promoCode)}" placeholder="${esc(t('cart.promo'))}" autocomplete="off" maxlength="24">
      <button class="btn btn--ghost btn--sm" type="submit">${esc(t('cart.apply'))}</button>
    </form>
    ${promoIssue ? `<p class="line-issue">${icon('info')}${esc(t(`errors.${promoIssue.code}`))}</p>` : ''}
    ${q.promo ? `<p class="promo-ok small">${icon('check')}${esc(L(q.promo.label))} <button type="button" class="linkish" data-remove-promo>${esc(t('cart.remove'))}</button></p>` : ''}
    ${totalsRows(q)}
    <a class="btn btn--shop btn--block" href="/cart?step=checkout" data-go-checkout ${q.lines.length ? '' : 'aria-disabled="true"'}>${esc(t('cart.checkout'))}</a>
    <div class="pay-icons" aria-label="${esc(t('checkout.payment.title'))}"><span>${icon('card')}${esc(t('checkout.payment.cardShort'))}</span><span>${icon('apple')}Pay</span><span>${icon('wallet')}BenefitPay</span></div>`;
}

async function loadCart() {
  if (!cart.get().items.length) { renderCart({ lines: [], issues: [], totals: {} }); return; }
  try {
    lastQuote = await cart.quote();
    renderCart(lastQuote);
  } catch (err) {
    linesEl.innerHTML = `<div class="notice notice--error">${esc(errorMessage(err))}</div>`;
  }
}

linesEl.addEventListener('click', (e) => {
  const li = e.target.closest('[data-key]'); if (!li) return;
  const key = li.dataset.key;
  const q = e.target.closest('[data-qty]');
  if (q) { const item = cart.find(key); cart.setQty(key, item.qty + Number(q.dataset.qty)); loadCart(); }
  if (e.target.closest('[data-remove]')) { cart.remove(key); toast(t('cart.removed')); loadCart(); }
});
sumEl.addEventListener('change', (e) => {
  if (e.target.name === 'cart-fulfilment') { cart.setOptions({ fulfilment: e.target.value }); loadCart(); }
  if (e.target.matches('[data-gift]')) { cart.setOptions({ giftWrap: e.target.checked }); loadCart(); }
});
sumEl.addEventListener('submit', (e) => {
  if (!e.target.matches('[data-promo]')) return;
  e.preventDefault();
  cart.setOptions({ promoCode: e.target.promo.value.trim().toUpperCase() });
  loadCart();
});
sumEl.addEventListener('click', (e) => {
  if (e.target.closest('[data-remove-promo]')) { cart.setOptions({ promoCode: '' }); loadCart(); }
  const go = e.target.closest('[data-go-checkout]');
  if (go) {
    e.preventDefault();
    if (lastQuote?.issues.some((i) => i.key !== 'promo')) { toast(t('cart.fixIssues'), { type: 'error' }); return; }
    history.pushState({ step: 'checkout' }, '', '/cart?step=checkout');
    startCheckout();
  }
});

// ------------------------------------------------------------------ CHECKOUT VIEW
const form = $('[data-checkout-form]');
const coSum = $('[data-checkout-summary]');

function renderCheckoutSummary(q) {
  coSum.innerHTML = `<h3>${esc(t('summary.orderSummary'))}</h3>
    <ul class="mini-lines">${q.lines.map((l) => `<li><span><b>${esc(lineTitle(l))}</b>${l.type === 'product' ? ` × ${l.qty}` : `<small>${esc(dateLong(l.date))} · ${esc(time(l.time))} · ${esc(t(l.guests === 1 ? 'table.guestOne' : 'table.guestsN', { n: l.guests }))}</small>`}</span><span class="price">${money(l.totalFils)}</span></li>`).join('')}</ul>
    ${totalsRows(q, { compact: true })}
    <a class="small" href="/cart" data-to-cart>${esc(t('checkout.editCart'))}</a>`;
  $('[data-pay]').innerHTML = `${icon('lock')}<span>${esc(t('checkout.payAmount', { amount: money(q.totals.totalFils) }))}</span>`;
}

async function refreshCheckoutQuote() {
  const s = cart.get();
  const fulfilment = form.querySelector('input[name=fulfilment]:checked')?.value || s.fulfilment;
  lastQuote = await cart.quote({ fulfilment });
  renderCheckoutSummary(lastQuote);
  return lastQuote;
}

function paintFulfilment(q) {
  const hasProducts = q.lines.some((l) => l.type === 'product');
  $('[data-fulfilment-block]').hidden = !hasProducts;
  $('[data-pay-step-no]').textContent = hasProducts ? '4' : '3';
  if (!hasProducts) return;
  const value = cart.get().fulfilment || 'delivery';
  form.querySelectorAll('input[name=fulfilment]').forEach((r) => { r.checked = r.value === value; });
  const del = value === 'delivery';
  $('[data-address-fields]').hidden = !del;
  const cn = $('[data-collection-note]');
  cn.hidden = del; cn.textContent = site ? L(site.store.collection) : '';
  $('[data-delivery-note]').textContent = site ? t('checkout.fulfilment.deliveryNote', { fee: money(site.store.delivery.feeFils), free: money(site.store.delivery.freeOverFils) }) : '';
}

function paintAccount() {
  const mode = form.querySelector('input[name=account]:checked')?.value || 'guest';
  $('[data-login-fields]').hidden = mode !== 'login';
  form.querySelector('[data-register-only]').hidden = mode !== 'register';
  form.querySelector('#co-pass').required = mode === 'register';
  $('[data-account-hint]').textContent = t(`checkout.account.${mode}Hint`);
}

function paintSignedIn() {
  const box = $('[data-account-signed-in]');
  if (!me) { box.hidden = true; $('[data-account-options]').hidden = false; return; }
  box.hidden = false; $('[data-account-options]').hidden = true;
  box.innerHTML = `${icon('user')}<span>${esc(t('checkout.account.signedInAs', { name: me.name, email: me.email }))}</span> <button type="button" class="linkish" data-logout>${esc(t('checkout.account.logout'))}</button>`;
  for (const [id, v] of [['co-name', me.name], ['co-email', me.email], ['co-phone', me.phone || '']]) { const el = $(`#${id}`); if (!el.value) el.value = v; }
}

async function startCheckout() {
  if (!cart.get().items.length) { show('cart'); loadCart(); return; }
  show('checkout');
  coSum.innerHTML = '<div class="skeleton" style="height:240px"></div>';
  /* checkout test-mode banner removed; the test payment page itself stays labelled */
  // restore any details typed earlier in this tab
  try { const saved = JSON.parse(sessionStorage.getItem('mh.checkout') || '{}'); for (const [k, v] of Object.entries(saved)) { const el = form.elements[k]; if (el && !el.value && typeof v === 'string' && el.type !== 'password' && el.type !== 'radio') el.value = v; }
    if (saved.paymentMethod) form.querySelectorAll('input[name=paymentMethod]').forEach((r) => { r.checked = r.value === saved.paymentMethod; }); } catch { /* ignore */ }
  try { me = (await api('/api/auth/me')).customer; } catch { me = null; }
  paintSignedIn(); paintAccount();
  try {
    const q = await refreshCheckoutQuote();
    if (q.issues.some((i) => i.key !== 'promo')) { toast(t('cart.fixIssues'), { type: 'error' }); history.replaceState(null, '', '/cart'); show('cart'); renderCart(q); return; }
    paintFulfilment(q);
  } catch (err) { coSum.innerHTML = `<p class="notice notice--error">${esc(errorMessage(err))}</p>`; }
}

form.addEventListener('change', async (e) => {
  if (e.target.name === 'fulfilment') { cart.setOptions({ fulfilment: e.target.value }); const q = await refreshCheckoutQuote(); paintFulfilment(q); }
  if (e.target.name === 'account') paintAccount();
});
const remember = () => {
  const keep = {};
  for (const el of form.elements) if (el.name && el.type !== 'password' && el.type !== 'radio' && el.type !== 'checkbox') keep[el.name] = el.value;
  keep.paymentMethod = form.querySelector('input[name=paymentMethod]:checked')?.value;
  try { sessionStorage.setItem('mh.checkout', JSON.stringify(keep)); } catch { /* ignore */ }
};
form.addEventListener('input', remember);
form.addEventListener('change', remember);
form.addEventListener('click', async (e) => {
  if (e.target.closest('[data-login]')) {
    const btn = e.target.closest('[data-login]');
    const email = $('#li-email').value.trim(); const password = $('#li-pass').value;
    const errs = {};
    if (!email) errs.loginEmail = 'required';
    if (!password) errs.loginPassword = 'required';
    if (showFieldErrors(form, errs)) return;
    setLoading(btn, true);
    try { me = (await api('/api/auth/login', { method: 'POST', body: { email, password } })).customer; paintSignedIn(); toast(t('checkout.account.welcome', { name: me.name })); }
    catch (err) { toast(errorMessage(err), { type: 'error' }); }
    finally { setLoading(btn, false); }
  }
  if (e.target.closest('[data-logout]')) { await api('/api/auth/logout', { method: 'POST' }); me = null; paintSignedIn(); paintAccount(); }
});
document.addEventListener('click', (e) => {
  const a = e.target.closest('[data-to-cart]');
  if (a) { e.preventDefault(); history.pushState(null, '', '/cart'); show('cart'); loadCart(); }
});

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const errors = validateForm(form);
  const mode = me ? 'guest' : form.querySelector('input[name=account]:checked').value;
  if (mode === 'register' && ($('#co-pass').value || '').length < 8) errors.password = 'password_short';
  // login fields are not part of order validation
  delete errors.loginEmail; delete errors.loginPassword;
  if (showFieldErrors(form, errors)) { toast(t('errors.validation_failed'), { type: 'error' }); return; }
  const btn = $('[data-pay]');
  setLoading(btn, true);
  const s = cart.get();
  const fd = new FormData(form);
  const customer = { name: fd.get('name'), email: fd.get('email'), phone: fd.get('phone') };
  try {
    if (mode === 'register') {
      me = (await api('/api/auth/register', { method: 'POST', body: { ...customer, password: fd.get('password') } })).customer;
    }
    const hasProducts = lastQuote?.lines.some((l) => l.type === 'product');
    const body = {
      items: s.items,
      customer,
      fulfilment: hasProducts ? (fd.get('fulfilment') || 'delivery') : undefined,
      address: hasProducts && fd.get('fulfilment') === 'delivery' ? { line1: fd.get('line1'), area: fd.get('area'), block: fd.get('block'), instructions: fd.get('instructions') } : undefined,
      promoCode: s.promoCode || undefined,
      giftWrap: !!s.giftWrap,
      paymentMethod: fd.get('paymentMethod'),
      lang: getLang()
    };
    const res = await api('/api/orders', { method: 'POST', body });
    sessionStorage.setItem('mh.pendingOrder', JSON.stringify({ ref: res.reference, t: res.accessToken }));
    show('payment');
    location.assign(res.redirectUrl); // hosted payment page (or labelled test page)
  } catch (err) {
    setLoading(btn, false);
    if (err.code === 'cart_changed') { toast(t('errors.cart_changed'), { type: 'error' }); history.replaceState(null, '', '/cart'); show('cart'); loadCart(); return; }
    if (err.details?.fields) { showFieldErrors(form, err.details.fields); toast(t('errors.validation_failed'), { type: 'error' }); return; }
    toast(errorMessage(err), { type: 'error' });
    if (['not_enough_seats', 'session_unavailable', 'slot_unavailable'].includes(err.code)) { await refreshCheckoutQuote().catch(() => {}); }
  }
});

// ------------------------------------------------------------------ CONFIRMATION VIEW
const confEl = $('[data-confirmation]');
let pollCount = 0;

function renderConfirmation(o) {
  const products = o.lines.filter((l) => l.type === 'product');
  const bookings = o.lines.filter((l) => l.type !== 'product');
  confEl.innerHTML = `
  <article class="receipt" id="receipt">
    <header class="receipt__head">
      ${tileIcon('check', 'turquoise')}
      <div>
        <span class="eyebrow" style="--accent:var(--turquoise)">${esc(t('confirm.eyebrow'))}</span>
        <h1>${esc(t('confirm.title', { name: o.customer.name.split(' ')[0] }))}</h1>
        <p class="lede">${esc(t('confirm.text', { email: o.customer.email }))}</p>
      </div>
    </header>
    
    <div class="receipt__meta">
      <div><span>${esc(t('confirm.reference'))}</span><b class="mono">${esc(o.reference)}</b></div>
      <div><span>${esc(t('confirm.date'))}</span><b>${esc(new Date(o.paidAt ? o.paidAt.replace(' ', 'T') + 'Z' : Date.now()).toLocaleString(getLang() === 'ar' ? 'ar-BH-u-nu-latn' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Bahrain' }))}</b></div>
      <div><span>${esc(t('confirm.payment'))}</span><b>${esc(t(`checkout.payment.${o.paymentMethod}Name`))}</b></div>
      <div><span>${esc(t('confirm.status'))}</span><b class="paid">${icon('check')}${esc(t('confirm.paid'))}</b></div>
    </div>
    <div class="receipt__grid">
      <section>
        <h2>${esc(t('confirm.customer'))}</h2>
        <p>${esc(o.customer.name)}<br>${esc(o.customer.email)}<br><span dir="ltr">${esc(o.customer.phone)}</span></p>
        ${o.fulfilment !== 'none' ? `<h2>${esc(t(o.fulfilment === 'delivery' ? 'confirm.deliveryTo' : 'confirm.collection'))}</h2>
          <p>${o.fulfilment === 'delivery' ? `${esc(o.address.line1)}<br>${esc(o.address.area)}${o.address.block ? `, ${esc(t('checkout.address.blockShort'))} ${esc(o.address.block)}` : ''}${o.address.instructions ? `<br><small class="muted">${esc(o.address.instructions)}</small>` : ''}<br><small class="muted">${esc(L(site?.store.delivery.estimate))}</small>` : esc(L(site?.store.collection))}</p>` : ''}
      </section>
      <section>
        ${products.length ? `<h2>${esc(t('cart.groupProducts'))}</h2><ul class="mini-lines">${products.map((l) => `<li><span><b>${esc(L(l.name))}</b> × ${l.qty}${Object.values(l.options || {}).length ? `<small>${Object.values(l.options).map((x) => esc(L(x.label))).join(' · ')}</small>` : ''}</span><span class="price">${money(l.totalFils)}</span></li>`).join('')}</ul>` : ''}
        ${bookings.length ? `<h2>${esc(t('confirm.sessions'))}</h2><ul class="mini-lines">${bookings.map((l) => `<li><span><b>${esc(L(l.name))}</b><small>${esc(dateLong(l.date))} · ${esc(time(l.time))} · ${esc(t(l.guests === 1 ? 'table.guestOne' : 'table.guestsN', { n: l.guests }))}</small></span><span class="price">${money(l.totalFils)}</span></li>`).join('')}</ul>
          <p class="small muted">${esc(site ? L(site.cancellationPolicy) : '')}</p>` : ''}
        <h2>${esc(t('confirm.paymentSummary'))}</h2>
        ${totalsRows({ totals: o.totals, promo: o.totals.promo, fulfilment: o.fulfilment }, { compact: true }).replace(esc(t('summary.total')), esc(t('confirm.totalPaid')))}
        ${o.testMode ? `<p class="small muted testpay__note">${icon('info')}${esc(t('confirm.testMode'))}</p>` : ''}
      </section>
    </div>
    <footer class="receipt__actions no-print">
      <button class="btn btn--ghost" type="button" data-print>${icon('printer')}<span>${esc(t('confirm.print'))}</span></button>
      <a class="btn btn--shop" href="/shop">${esc(t('cart.continue'))}</a>
      <a class="btn btn--book" href="/bookings">${esc(t('confirm.bookAnother'))}</a>
    </footer>
  </article>`;
  confEl.querySelector('[data-print]').addEventListener('click', () => window.print());
}

function renderPaymentProblem(o, kind) {
  const failed = kind === 'failed';
  confEl.innerHTML = `<div class="result-card">
    ${tileIcon(failed ? 'info' : 'close', failed ? 'terracotta' : 'saffron')}
    <h1>${esc(t(failed ? 'confirm.failedTitle' : 'confirm.cancelledTitle'))}</h1>
    <p class="lede">${esc(t(failed ? 'confirm.failedText' : 'confirm.cancelledText'))}</p>
    <p class="small muted">${esc(t('confirm.reference'))}: <span class="mono">${esc(o.reference)}</span></p>
    <div class="hero__ctas" style="justify-content:center"><a class="btn btn--shop" href="/cart?step=checkout">${esc(t('confirm.tryAgain'))}</a><a class="btn btn--ghost" href="/cart">${esc(t('checkout.backToCart'))}</a></div>
  </div>`;
}

function renderPending(o) {
  confEl.innerHTML = `<div class="result-card">
    <span class="spinner-tile" aria-hidden="true"></span>
    <h1>${esc(t('confirm.pendingTitle'))}</h1>
    <p class="lede">${esc(t('confirm.pendingText'))}</p>
    <p class="small muted">${esc(t('confirm.reference'))}: <span class="mono">${esc(o.reference)}</span></p>
    <button class="btn btn--ghost" type="button" data-recheck>${esc(t('confirm.checkAgain'))}</button>
  </div>`;
  confEl.querySelector('[data-recheck]').addEventListener('click', () => { pollCount = 0; checkOrder(); });
}

let currentOrder = null;
async function checkOrder() {
  const ref = params.get('order'); const tok = params.get('t');
  show('confirmation');
  if (!currentOrder) confEl.innerHTML = `<div class="result-card"><span class="spinner-tile" aria-hidden="true"></span><h1>${esc(t('confirm.verifying'))}</h1></div>`;
  try {
    const o = await api(`/api/orders/${encodeURIComponent(ref)}?t=${encodeURIComponent(tok)}`);
    currentOrder = o;
    if (o.status === 'paid') {
      // Payment verified server-side: the cart has been turned into an order.
      const pending = JSON.parse(sessionStorage.getItem('mh.pendingOrder') || 'null');
      if (pending?.ref === o.reference) {
        cart.clear(); sessionStorage.removeItem('mh.pendingOrder'); sessionStorage.removeItem('mh.checkout');
      }
      renderConfirmation(o);
    } else if (o.status === 'pending_payment') {
      renderPending(o);
      if (pollCount++ < 20) setTimeout(checkOrder, 3000);
    } else renderPaymentProblem(o, o.status === 'payment_failed' ? 'failed' : 'cancelled');
  } catch (err) {
    confEl.innerHTML = `<div class="result-card">${tileIcon('info', 'terracotta')}<h1>${esc(t('confirm.notFound'))}</h1><p class="muted">${esc(errorMessage(err))}</p><a class="btn btn--ghost" href="/cart">${esc(t('checkout.backToCart'))}</a></div>`;
  }
}

document.addEventListener('langchange', () => {
  const v = document.querySelector('[data-view]:not([hidden])')?.dataset.view;
  if (v === 'cart' && lastQuote) renderCart(lastQuote);
  if (v === 'checkout' && lastQuote) { renderCheckoutSummary(lastQuote); paintAccount(); paintSignedIn(); paintFulfilment(lastQuote); }
  if (v === 'confirmation' && currentOrder) { currentOrder.status === 'paid' ? renderConfirmation(currentOrder) : checkOrder(); }
});
document.addEventListener('cartchange', () => { if (!$('[data-view="cart"]').hidden) loadCart(); });
window.addEventListener('popstate', () => route());

function route() {
  const p = new URLSearchParams(location.search);
  if (p.get('order') && p.get('t')) { params.set('order', p.get('order')); params.set('t', p.get('t')); checkOrder(); }
  else if (p.get('step') === 'checkout') startCheckout();
  else { show('cart'); loadCart(); }
}
route();
