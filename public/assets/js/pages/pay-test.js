// Clearly-labelled TEST payment page. Only works when the server runs with PAYMENT_PROVIDER=test.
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
const banner = card.querySelector('.notice').outerHTML;
// Only allow returning to our own site
const safeReturn = (() => { try { const u = new URL(ret, location.origin); return u.origin === location.origin ? u.pathname + u.search : '/cart'; } catch { return '/cart'; } })();

try {
  const pay = await api(`/api/payments/test/${encodeURIComponent(id)}`);
  card.innerHTML = `${banner}
    <span class="eyebrow" style="--accent:var(--gold)">${esc(t('testpay.eyebrow'))}</span>
    <p class="small muted" style="margin:0">${esc(t('testpay.order'))}: <b class="mono">${esc(pay.reference)}</b> · ${esc(t(`checkout.payment.${pay.method}Name`))}</p>
    <p class="testpay__amount">${money(pay.amountFils)}</p>
    <p>${esc(t('testpay.choose'))}</p>
    <div class="testpay__actions">
      <button class="btn btn--shop" data-outcome="approve">${esc(t('testpay.approve'))}</button>
      <button class="btn btn--danger" data-outcome="decline">${esc(t('testpay.decline'))}</button>
      <button class="btn btn--ghost" data-outcome="cancel">${esc(t('testpay.cancel'))}</button>
      <button class="btn btn--ghost" data-outcome="pending">${esc(t('testpay.pending'))}</button>
    </div>`;
  if (pay.status !== 'INITIATED') card.insertAdjacentHTML('beforeend', `<p class="notice">${esc(t('testpay.already'))}</p>`);
  card.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-outcome]'); if (!b) return;
    setLoading(b, true);
    try { await api(`/api/payments/test/${encodeURIComponent(id)}`, { method: 'POST', body: { outcome: b.dataset.outcome } }); location.replace(safeReturn); }
    catch (err) { setLoading(b, false); alert(errorMessage(err)); }
  });
} catch (err) {
  card.innerHTML = `${banner}<p class="notice notice--error">${esc(errorMessage(err))}</p><a class="btn btn--ghost" href="/cart">${esc(t('checkout.backToCart'))}</a>`;
}
