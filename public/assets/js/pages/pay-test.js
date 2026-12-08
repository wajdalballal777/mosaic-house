// Demo payment page (test provider). Styled like a real payment step; a footnote states no money is charged. Only works when the server runs with PAYMENT_PROVIDER=test.
import { initI18n, t } from '../core/i18n.js?v=20261208b';
import { api } from '../core/api.js?v=20261208b';
import { money } from '../core/format.js?v=20261208b';
import { esc, setLoading, errorMessage } from '../core/ui.js?v=20261208b';

await initI18n();
document.getElementById('site-header').classList.add('site-header--focus');
const p = new URLSearchParams(location.search);
const id = p.get('payment');
const ret = p.get('return') || '/cart';
const card = document.querySelector('[data-testpay]');
const banner = '';
// Only allow returning to our own site
const safeReturn = (() => { try { const u = new URL(ret, location.origin); return u.origin === location.origin ? u.pathname + u.search : '/cart'; } catch { return '/cart'; } })();

try {
  const pay = await api(`/api/payments/test/${encodeURIComponent(id)}`);
  const methodIcon = { card: 'card', applepay: 'apple', benefitpay: 'wallet' }[pay.method] || 'card';
  card.innerHTML = `
    <div class="testpay__head">
      <span class="testpay__lock"><svg width="18" height="18"><use href="#i-lock"/></svg></span>
      <div><h1 class="testpay__title">${esc(t('testpay.title'))}</h1>
      <p class="small muted" style="margin:0">${esc(t('testpay.order'))} <b class="mono">${esc(pay.reference)}</b></p></div>
    </div>
    <div class="testpay__total"><span class="muted">${esc(t('testpay.total'))}</span><span class="testpay__amount">${money(pay.amountFils)}</span></div>
    <div class="testpay__method"><svg width="20" height="20"><use href="#i-${methodIcon}"/></svg><span>${esc(t('testpay.payWith'))} <b>${esc(t(`checkout.payment.${pay.method}Name`))}</b></span></div>
    <div class="testpay__actions">
      <button class="btn btn--shop btn--lg" data-outcome="approve">${esc(t('testpay.approve', { amount: money(pay.amountFils) }))}</button>
      <button class="btn btn--ghost" data-outcome="cancel">${esc(t('testpay.cancel'))}</button>
    </div>
    <details class="testpay__more"><summary>${esc(t('testpay.more'))}</summary>
      <div class="testpay__actions">
        <button class="btn btn--ghost btn--sm" data-outcome="decline">${esc(t('testpay.decline'))}</button>
        <button class="btn btn--ghost btn--sm" data-outcome="pending">${esc(t('testpay.pending'))}</button>
      </div>
    </details>
    <p class="testpay__note small muted"><svg width="14" height="14"><use href="#i-info"/></svg>${esc(t('testpay.note'))}</p>`;
  if (pay.status !== 'INITIATED') card.insertAdjacentHTML('beforeend', `<p class="notice">${esc(t('testpay.already'))}</p>`);
  card.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-outcome]'); if (!b) return;
    setLoading(b, true);
    try { await api(`/api/payments/test/${encodeURIComponent(id)}`, { method: 'POST', body: { outcome: b.dataset.outcome } }); location.replace(safeReturn); }
    catch (err) { setLoading(b, false); card.insertAdjacentHTML('beforeend', `<p class="notice notice--error">${esc(errorMessage(err))}</p>`); }
  });
} catch (err) {
  card.innerHTML = `${banner}<p class="notice notice--error">${esc(errorMessage(err))}</p><a class="btn btn--ghost" href="/cart">${esc(t('checkout.backToCart'))}</a>`;
}
