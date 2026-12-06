// LOCAL TEST MODE — no payment provider is contacted and no money moves.
// The customer is sent to /pay/test.html, a clearly labelled page where a tester chooses
// the outcome (approved / declined / cancelled / left pending). Verification still happens
// server-side against the stored test payment, exactly like the real flow.
import { get, run } from '../../lib/db.js';
import { id } from '../../lib/http.js';

export const testProvider = {
  name: 'test',
  async createPayment(order, { returnUrl }) {
    const paymentId = id('testpay_', 15);
    run('INSERT INTO test_payments (id, order_id, amount_fils, method) VALUES (?, ?, ?, ?)', paymentId, order.id, order.totals.totalFils, order.paymentMethod);
    const url = `/pay/test.html?payment=${encodeURIComponent(paymentId)}&return=${encodeURIComponent(returnUrl)}`;
    return { paymentId, redirectUrl: url, rawStatus: 'INITIATED' };
  },
  async retrievePayment(paymentId) {
    const p = get('SELECT t.*, o.reference FROM test_payments t JOIN orders o ON o.id = t.order_id WHERE t.id = ?', paymentId);
    if (!p) return { status: 'failed', rawStatus: 'NOT_FOUND' };
    const map = { CAPTURED: 'paid', INITIATED: 'pending', DECLINED: 'failed', CANCELLED: 'cancelled' };
    return { status: map[p.status] || 'failed', rawStatus: p.status, amountFils: p.amount_fils, currency: 'BHD', reference: p.reference };
  },
  getForPage(paymentId) {
    return get('SELECT t.id, t.amount_fils, t.method, t.status, o.reference FROM test_payments t JOIN orders o ON o.id = t.order_id WHERE t.id = ?', paymentId);
  },
  setOutcome(paymentId, outcome) {
    const status = { approve: 'CAPTURED', decline: 'DECLINED', cancel: 'CANCELLED', pending: 'INITIATED' }[outcome];
    const res = run("UPDATE test_payments SET status = ? WHERE id = ? AND status = 'INITIATED'", status, paymentId);
    return res.changes > 0;
  }
};
