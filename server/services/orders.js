// Orders: create (re-price + re-validate seats) → hand off to payment provider → verify → confirm.
import { get, run, all, transaction } from '../lib/db.js';
import { HttpError, conflict, badRequest, notFound, id, reference, safeEqual } from '../lib/http.js';
import { validate } from '../lib/validate.js';
import { config } from '../lib/env.js';
import { quote } from './pricing.js';
import { revalidateHoldInTx } from './availability.js';
import { content } from './content.js';
import { getProvider, PAYMENT_METHODS } from './payments/index.js';
import { sendEmail, orderConfirmationEmail } from './email.js';

export function validateCheckout(body) {
  const v = validate(body.customer || {})
    .string('name', { min: 2, max: 80 })
    .email('email')
    .phone('phone');
  const customer = v.done();
  const top = validate(body)
    .oneOf('paymentMethod', PAYMENT_METHODS)
    .oneOf('fulfilment', ['delivery', 'collection'], { required: false })
    .string('promoCode', { required: false, max: 24 })
    .oneOf('lang', ['en', 'ar'], { required: false })
    .bool('giftWrap')
    .done();
  return { customer, ...top };
}

export function validateAddress(address) {
  return validate(address || {})
    .string('line1', { min: 3, max: 120 })
    .string('area', { min: 2, max: 60 })
    .string('block', { required: false, max: 20 })
    .text('instructions', { max: 300 })
    .done();
}

function publicOrder(o) {
  return {
    reference: o.reference,
    status: o.status,
    customer: JSON.parse(o.customer_json),
    fulfilment: o.fulfilment,
    address: o.address_json ? JSON.parse(o.address_json) : null,
    lines: JSON.parse(o.lines_json),
    totals: JSON.parse(o.totals_json),
    promoCode: o.promo_code,
    giftWrap: !!o.gift_wrap,
    paymentMethod: o.payment_method,
    paymentProvider: o.payment_provider,
    testMode: o.payment_provider === 'test',
    paymentStatus: o.payment_status,
    paidAt: o.paid_at,
    createdAt: o.created_at,
    emailSent: !!o.email_sent_at
  };
}

export async function createOrder(body, { customerId } = {}) {
  const input = validateCheckout(body);
  const q = quote(body.items, { promoCode: input.promoCode, giftWrap: input.giftWrap, fulfilment: input.fulfilment });
  if (!q.lines.length) throw badRequest('empty_cart', 'Your cart is empty.');
  // Any change (sold out, reduced stock, bad promo, unavailable slot) sends the customer back to review.
  if (q.issues.length) throw conflict('cart_changed', 'Some items in your cart have changed. Please review your cart.', { issues: q.issues });

  let address = null;
  if (q.fulfilment === 'delivery') {
    try { address = validateAddress(body.address); }
    catch (e) { if (e instanceof HttpError) e.details = { fields: Object.fromEntries(Object.entries(e.details.fields).map(([k, v]) => [`address.${k}`, v])) }; throw e; }
  }

  // No duplicate bookings for the same slot inside one cart.
  const seen = new Set();
  for (const l of q.lines.filter((x) => x.type !== 'product')) {
    const k = l.type === 'workshop' ? `w:${l.sessionId}` : `t:${l.date}:${l.time}`;
    if (seen.has(k)) throw conflict('duplicate_in_cart', 'The same session appears twice in your cart. Please combine them into one booking.');
    seen.add(k);
  }

  const store = content.store();
  const orderId = id('ord_');
  const ref = reference('MH');
  const accessToken = id('', 24);
  const ttl = content.bookingConfig().checkoutHoldMinutes * 60_000;
  const provider = getProvider();

  transaction(() => {
    if (!customerId) {
      // Guest checkout: keep a customer record (no password) so the studio has their contact details.
      const existing = get('SELECT id, password_hash FROM customers WHERE email = ?', input.customer.email);
      if (!existing) { customerId = id('cus_'); run('INSERT INTO customers (id, email, name, phone) VALUES (?, ?, ?, ?)', customerId, input.customer.email, input.customer.name, input.customer.phone); }
      else if (!existing.password_hash) customerId = existing.id;
    }
    for (const l of q.lines) {
      if (l.type === 'product') {
        const row = get('SELECT stock FROM products WHERE id = ?', l.productId);
        if (row.stock !== null && row.stock < l.qty) throw conflict('out_of_stock', 'An item in your cart has just sold out.', { productId: l.productId });
        continue;
      }
      // Same customer already holds a confirmed booking for this slot → duplicate booking attempt.
      const dup = l.type === 'workshop'
        ? get("SELECT 1 FROM bookings WHERE kind='workshop' AND session_id = ? AND customer_email = ? AND status='confirmed'", l.sessionId, input.customer.email)
        : get("SELECT 1 FROM bookings WHERE kind='table' AND date = ? AND time = ? AND customer_email = ? AND status='confirmed'", l.date, l.time, input.customer.email);
      if (dup) throw conflict('duplicate_booking', 'You already have a confirmed booking for this session.', { key: l.key });
      if (!l.holdId) throw conflict('hold_missing', 'Please re-select your booking time.', { key: l.key });
      revalidateHoldInTx(l.holdId, { kind: l.type, sessionId: l.sessionId, projectId: l.projectId, date: l.date, time: l.time, guests: l.guests }, orderId, ttl);
    }
    run(`INSERT INTO orders (id, reference, access_token, customer_id, customer_json, fulfilment, address_json, lines_json, totals_json, promo_code, gift_wrap, lang, status, payment_method, payment_provider)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_payment', ?, ?)`,
      orderId, ref, accessToken, customerId || null, JSON.stringify(input.customer), q.fulfilment, address ? JSON.stringify(address) : null,
      JSON.stringify(q.lines), JSON.stringify({ ...q.totals, currency: store.currency, promo: q.promo }), q.promo?.code || null, input.giftWrap && q.totals.giftWrapFils > 0 ? 1 : 0,
      input.lang || 'en', input.paymentMethod, provider.name);
  });

  const order = { id: orderId, reference: ref, customer: input.customer, totals: q.totals, paymentMethod: input.paymentMethod };
  const returnUrl = `${config.publicUrl}/cart?order=${ref}&t=${accessToken}`;
  try {
    const payment = await provider.createPayment(order, { returnUrl, webhookUrl: `${config.publicUrl}/api/payments/webhook/${provider.name}` });
    run("UPDATE orders SET payment_id = ?, payment_status = ?, updated_at = datetime('now') WHERE id = ?", payment.paymentId, payment.rawStatus, orderId);
    return { reference: ref, accessToken, redirectUrl: payment.redirectUrl, testMode: provider.name === 'test' };
  } catch (err) {
    run("UPDATE orders SET status = 'payment_failed', payment_status = 'CREATE_FAILED', updated_at = datetime('now') WHERE id = ?", orderId);
    run('UPDATE holds SET order_id = NULL WHERE order_id = ?', orderId);
    console.error('[payments] could not start payment:', err.message);
    throw new HttpError(502, 'payment_unavailable', 'We could not reach the payment service. Nothing has been charged, so please try again.');
  }
}

function loadOrder(ref, token) {
  const o = get('SELECT * FROM orders WHERE reference = ?', String(ref || ''));
  if (!o || !token || !safeEqual(o.access_token, token)) throw notFound('order_not_found', 'Order not found.');
  return o;
}

/** Verify payment with the provider (server-side) and finalise the order exactly once. */
export async function verifyOrder(ref, token) {
  let o = loadOrder(ref, token);
  if (o.status === 'pending_payment' && o.payment_id) {
    const provider = getProvider(o.payment_provider);
    const result = await provider.retrievePayment(o.payment_id);
    const totals = JSON.parse(o.totals_json);
    if (result.status === 'paid') {
      if (result.amountFils !== totals.totalFils || (result.currency && result.currency !== 'BHD')) {
        run("UPDATE orders SET payment_status = 'AMOUNT_MISMATCH', updated_at = datetime('now') WHERE id = ?", o.id);
        console.error(`[payments] amount mismatch on ${o.reference}`);
      } else {
        finalisePaidOrder(o, result.rawStatus);
      }
    } else if (result.status === 'failed' || result.status === 'cancelled') {
      run(`UPDATE orders SET status = ?, payment_status = ?, updated_at = datetime('now') WHERE id = ? AND status = 'pending_payment'`,
        result.status === 'failed' ? 'payment_failed' : 'cancelled', result.rawStatus, o.id);
      run('UPDATE holds SET order_id = NULL WHERE order_id = ?', o.id); // seats stay held for the customer to retry
    } else {
      run("UPDATE orders SET payment_status = ?, updated_at = datetime('now') WHERE id = ?", result.rawStatus, o.id);
    }
    o = get('SELECT * FROM orders WHERE id = ?', o.id);
  }
  if (o.status === 'paid' && !o.email_sent_at) await sendConfirmation(o);
  return publicOrder(get('SELECT * FROM orders WHERE id = ?', o.id));
}

function finalisePaidOrder(o, rawStatus) {
  transaction(() => {
    const fresh = get('SELECT status FROM orders WHERE id = ?', o.id);
    if (fresh.status === 'paid') return; // idempotent: webhook + redirect may both arrive
    const lines = JSON.parse(o.lines_json);
    const customer = JSON.parse(o.customer_json);
    for (const l of lines) {
      if (l.type === 'product') {
        run('UPDATE products SET stock = MAX(stock - ?, 0) WHERE id = ? AND stock IS NOT NULL', l.qty, l.productId);
      } else {
        run(`INSERT INTO bookings (id, order_id, kind, session_id, project_id, date, time, guests, customer_email) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          id('bk_'), o.id, l.type, l.sessionId || null, l.projectId || null, l.date, l.time, l.guests, customer.email);
        if (l.holdId) run('DELETE FROM holds WHERE id = ?', l.holdId);
      }
    }
    run("UPDATE orders SET status = 'paid', payment_status = ?, paid_at = datetime('now'), updated_at = datetime('now') WHERE id = ?", rawStatus, o.id);
  });
}

async function sendConfirmation(o) {
  try {
    const order = { ...publicOrder(o), lang: o.lang };
    const { subject, html } = orderConfirmationEmail(order);
    await sendEmail({ to: order.customer.email, subject, html });
    run("UPDATE orders SET email_sent_at = datetime('now') WHERE id = ?", o.id);
  } catch (err) {
    console.error('[email] order confirmation failed:', err.message);
  }
}

/** Webhook: never trust the body — look the payment up and verify through the provider. */
export async function handleWebhook(providerName, paymentId) {
  const o = get('SELECT reference, access_token FROM orders WHERE payment_id = ? AND payment_provider = ?', String(paymentId || ''), providerName);
  if (!o) return false;
  await verifyOrder(o.reference, o.access_token);
  return true;
}

export function ordersForCustomer(customerId) {
  return all('SELECT * FROM orders WHERE customer_id = ? ORDER BY created_at DESC LIMIT 20', customerId).map(publicOrder);
}
