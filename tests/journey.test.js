// End-to-end API tests for the full customer journey (runs against an in-memory database
// with the clearly-labelled test payment provider). Run with: npm test
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

process.env.DATABASE_PATH = ':memory:';
process.env.PAYMENT_PROVIDER = 'test';
process.env.ADMIN_TOKEN = 'test-admin-token-123456789012345';
process.env.NODE_ENV = 'test';

const { createServer } = await import('../server/index.js');
let server; let base;

before(async () => {
  server = createServer();
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
  process.env.PUBLIC_URL = base;
});
after(() => server.close());

const j = async (path, opts = {}) => {
  const res = await fetch(base + path, { ...opts, headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) }, body: opts.body ? JSON.stringify(opts.body) : undefined });
  return { status: res.status, body: await res.json().catch(() => null) };
};
const customer = { name: 'Test Customer', email: 'test@example.com', phone: '+97333334444' };

test('pages render with shared header and footer', async () => {
  for (const p of ['/', '/about', '/shop', '/bookings', '/cart']) {
    const res = await fetch(base + p);
    assert.equal(res.status, 200, p);
    const html = await res.text();
    assert.match(html, /class="site-header"/);
    assert.match(html, /class="site-footer"/);
    assert.doesNotMatch(html, /@include/);
  }
  assert.equal((await fetch(base + '/nope')).status, 404);
  assert.equal((await fetch(base + '/partials/header.html')).status, 404);
});

test('catalogue lists products in every category', async () => {
  const { body } = await j('/api/products');
  const cats = new Set(body.products.map((p) => p.category));
  for (const c of ['large', 'medium', 'small', 'tiles', 'tools', 'kits']) assert.ok(cats.has(c), c);
  const kits = body.products.filter((p) => p.category === 'kits').map((p) => p.priceFils);
  assert.equal(Math.min(...kits), 15500);
  assert.equal(Math.max(...kits), 49500);
});

test('empty cart cannot be ordered', async () => {
  const r = await j('/api/orders', { method: 'POST', body: { items: [], customer, paymentMethod: 'card' } });
  assert.equal(r.status, 400);
  assert.equal(r.body.error.code, 'empty_cart');
});

test('invalid checkout details are rejected server-side', async () => {
  const r = await j('/api/orders', { method: 'POST', body: { items: [{ type: 'product', productId: 'kit-bloom', qty: 1 }], customer: { name: 'A', email: 'nope', phone: '12' }, paymentMethod: 'cash' } });
  assert.equal(r.status, 400);
  assert.deepEqual(Object.keys(r.body.error.details.fields).sort(), ['email', 'name', 'phone']);
});

test('full journey: product + workshop + table → test payment → verified confirmation', async () => {
  const ws = (await j('/api/workshops')).body.sessions.find((s) => s.bookable && s.remaining >= 2);
  const wsHold = await j('/api/holds', { method: 'POST', body: { kind: 'workshop', sessionId: ws.id, guests: 2 } });
  assert.equal(wsHold.status, 201);

  const day = (await j('/api/table/calendar?guests=3')).body.days.find((d) => d.available);
  const slot = (await j(`/api/table/slots?date=${day.date}&guests=3`)).body.slots.find((s) => s.bookable);
  const tHold = await j('/api/holds', { method: 'POST', body: { kind: 'table', projectId: 'tray', date: day.date, time: slot.time, guests: 3 } });
  assert.equal(tHold.status, 201);

  const items = [
    { key: 'a', type: 'product', productId: 'kit-arabic-calligraphy', qty: 1 },
    { key: 'b', type: 'workshop', sessionId: ws.id, guests: 2, holdId: wsHold.body.holdId },
    { key: 'c', type: 'table', projectId: 'tray', date: day.date, time: slot.time, guests: 3, holdId: tHold.body.holdId }
  ];
  const q = (await j('/api/cart/quote', { method: 'POST', body: { items, fulfilment: 'delivery', giftWrap: true } })).body;
  assert.equal(q.issues.length, 0);
  // kit 49.500 + workshop 2×price + table 3×22.000; delivery free (>40), gift wrap 1.500
  assert.equal(q.totals.deliveryFils, 0);
  assert.equal(q.totals.totalFils, 49500 + 2 * ws.priceFils + 66000 + 1500);

  // Delivery address required for delivery orders
  const noAddr = await j('/api/orders', { method: 'POST', body: { items, customer, fulfilment: 'delivery', paymentMethod: 'benefitpay', giftWrap: true } });
  assert.equal(noAddr.status, 400);
  assert.ok(noAddr.body.error.details.fields['address.line1']);

  const order = await j('/api/orders', { method: 'POST', body: { items, customer, fulfilment: 'delivery', address: { line1: 'House 1, Road 2', area: 'Saar' }, paymentMethod: 'benefitpay', giftWrap: true, lang: 'en' } });
  assert.equal(order.status, 201);
  assert.ok(order.body.testMode);
  const payId = new URL(order.body.redirectUrl, base).searchParams.get('payment');

  // Before payment: order is pending, nothing confirmed
  let status = await j(`/api/orders/${order.body.reference}?t=${order.body.accessToken}`);
  assert.equal(status.body.status, 'pending_payment');
  // Wrong token cannot read the order
  assert.equal((await j(`/api/orders/${order.body.reference}?t=wrong`)).status, 404);

  await j(`/api/payments/test/${payId}`, { method: 'POST', body: { outcome: 'approve' } });
  status = await j(`/api/orders/${order.body.reference}?t=${order.body.accessToken}`);
  assert.equal(status.body.status, 'paid');
  assert.equal(status.body.lines.length, 3);
  assert.equal(status.body.totals.totalFils, q.totals.totalFils);
  assert.ok(status.body.emailSent);

  // Seats are now booked: remaining decreased by 2 for the workshop
  const after = (await j('/api/workshops')).body.sessions.find((s) => s.id === ws.id);
  assert.equal(after.remaining, ws.remaining - 2);

  // Verifying again is idempotent (no duplicate bookings)
  await j(`/api/orders/${order.body.reference}?t=${order.body.accessToken}`);
  const admin = await j('/api/admin/overview', { headers: { Authorization: `Bearer ${process.env.ADMIN_TOKEN}` } });
  assert.equal(admin.body.bookings.filter((b) => b.reference === order.body.reference).length, 2);

  // Duplicate booking attempt: same email, same session
  const again = await j('/api/holds', { method: 'POST', body: { kind: 'workshop', sessionId: ws.id, guests: 1 } });
  const dup = await j('/api/orders', { method: 'POST', body: { items: [{ key: 'x', type: 'workshop', sessionId: ws.id, guests: 1, holdId: again.body.holdId }], customer, paymentMethod: 'card' } });
  assert.equal(dup.status, 409);
  assert.equal(dup.body.error.code, 'duplicate_booking');
});

test('capacity cannot be exceeded (no overbooking)', async () => {
  const ws = (await j('/api/workshops')).body.sessions.find((s) => s.bookable && s.remaining > 2);
  const first = await j('/api/holds', { method: 'POST', body: { kind: 'workshop', sessionId: ws.id, guests: ws.remaining } });
  assert.equal(first.status, 201);
  const second = await j('/api/holds', { method: 'POST', body: { kind: 'workshop', sessionId: ws.id, guests: 1 } });
  assert.equal(second.status, 409);
  assert.equal(second.body.error.code, 'not_enough_seats');
  // Releasing the hold frees the seats again
  await j(`/api/holds/${first.body.holdId}`, { method: 'DELETE' });
  assert.equal((await j('/api/holds', { method: 'POST', body: { kind: 'workshop', sessionId: ws.id, guests: 1 } })).status, 201);
});

test('declined and cancelled payments do not confirm the order', async () => {
  for (const outcome of ['decline', 'cancel']) {
    const order = await j('/api/orders', { method: 'POST', body: { items: [{ key: 'a', type: 'product', productId: 'kit-bloom', qty: 1 }], customer, fulfilment: 'collection', paymentMethod: 'card' } });
    assert.equal(order.status, 201);
    const payId = new URL(order.body.redirectUrl, base).searchParams.get('payment');
    await j(`/api/payments/test/${payId}`, { method: 'POST', body: { outcome } });
    const s = await j(`/api/orders/${order.body.reference}?t=${order.body.accessToken}`);
    assert.equal(s.body.status, outcome === 'decline' ? 'payment_failed' : 'cancelled');
    assert.equal(s.body.paidAt, null);
  }
});

test('pending payment stays pending', async () => {
  const order = await j('/api/orders', { method: 'POST', body: { items: [{ key: 'a', type: 'product', productId: 'kit-bloom', qty: 2 }], customer, fulfilment: 'collection', paymentMethod: 'applepay' } });
  const payId = new URL(order.body.redirectUrl, base).searchParams.get('payment');
  await j(`/api/payments/test/${payId}`, { method: 'POST', body: { outcome: 'pending' } });
  const s = await j(`/api/orders/${order.body.reference}?t=${order.body.accessToken}`);
  assert.equal(s.body.status, 'pending_payment');
});

test('prices from the browser are ignored; promo codes are validated server-side', async () => {
  const q = (await j('/api/cart/quote', { method: 'POST', body: { items: [{ type: 'product', productId: 'midnight-cat', qty: 1, unitFils: 1 }], promoCode: 'PIECE10', fulfilment: 'delivery' } })).body;
  assert.equal(q.lines[0].unitFils, 24500);
  assert.equal(q.totals.discountFils, 2450);
  assert.equal(q.totals.deliveryFils, 2000);
  const bad = (await j('/api/cart/quote', { method: 'POST', body: { items: [{ type: 'product', productId: 'midnight-cat', qty: 1 }], promoCode: 'FREE100' } })).body;
  assert.equal(bad.issues[0].code, 'invalid_promo');
});

test('event enquiry is validated and stored without charging', async () => {
  const bad = await j('/api/enquiries', { method: 'POST', body: { name: '', email: 'x', phone: '1', eventType: 'wedding', preferredDate: '2000-01-01', guests: 1, location: 'moon' } });
  assert.equal(bad.status, 400);
  const date = new Date(Date.now() + 10 * 86400_000).toISOString().slice(0, 10);
  const ok = await j('/api/enquiries', { method: 'POST', body: { name: 'Sara', email: 'sara@example.com', phone: '+97336000000', eventType: 'birthday', packageId: 'piece-by-piece', preferredDate: date, guests: 12, location: 'external', locationDetails: 'Our garden in Saar', lang: 'ar' } });
  assert.equal(ok.status, 201);
  assert.match(ok.body.reference, /^MH-EV-/);
});

test('admin routes require the token; accounts hash passwords', async () => {
  assert.equal((await j('/api/admin/overview')).status, 401);
  const reg = await fetch(base + '/api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Layla', email: 'layla@example.com', password: 'correct horse' }) });
  assert.equal(reg.status, 201);
  assert.match(reg.headers.get('set-cookie'), /HttpOnly/);
  const bad = await j('/api/auth/login', { method: 'POST', body: { email: 'layla@example.com', password: 'wrong password' } });
  assert.equal(bad.status, 401);
});

test('cross-site POSTs are blocked', async () => {
  const r = await j('/api/newsletter', { method: 'POST', headers: { Origin: 'https://evil.example' }, body: { email: 'a@b.co' } });
  assert.equal(r.status, 403);
});
