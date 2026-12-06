// JSON API. Every write endpoint validates its input on the server and is rate limited.
import { createRouter, readJson, sendJson, rateLimit, badRequest, notFound, HttpError, id, reference, safeEqual } from '../lib/http.js';
import { validate, todayInBahrain, addDays } from '../lib/validate.js';
import { get, all, run, transaction } from '../lib/db.js';
import { config } from '../lib/env.js';
import { content, toFils } from '../services/content.js';
import { listProducts, getProduct, productReviews, addReview } from '../services/catalog.js';
import { listWorkshopSessions, tableDay, tableCalendar, createHold, releaseHold, ensureSessions } from '../services/availability.js';
import { quote } from '../services/pricing.js';
import { createOrder, verifyOrder, handleWebhook, ordersForCustomer } from '../services/orders.js';
import { getProvider, paymentMode } from '../services/payments/index.js';
import { testProvider } from '../services/payments/test.js';
import { sendEmail, enquiryEmails } from '../services/email.js';
import { register, login, logout, currentCustomer } from '../services/auth.js';

export const router = createRouter();

// ---------- Site content -------------------------------------------------------
router.get('/api/site', (req, res) => {
  const b = content.business();
  const store = content.store();
  sendJson(res, 200, {
    business: { name: b.name, tagline: b.tagline, phone: b.phone, whatsapp: b.whatsapp, email: b.email, address: b.address, instagram: b.instagram, hours: b.hours, mapUrl: b.mapUrl },
    store: { currency: store.currency, vat: store.vat, delivery: { feeFils: toFils(store.delivery.fee), freeOverFils: toFils(store.delivery.freeOver), estimate: store.delivery.estimate }, collection: store.collection, giftWrapFils: toFils(store.giftWrap.fee) },
    payments: paymentMode(),
    cancellationPolicy: content.bookingConfig().cancellationPolicy
  });
});

// ---------- Shop ---------------------------------------------------------------
router.get('/api/products', (req, res) => {
  sendJson(res, 200, { categories: content.categories(), products: listProducts() });
});

router.get('/api/products/:slug', (req, res, { params }) => {
  const product = getProduct(params.slug);
  if (!product) throw notFound('product_not_found', 'Product not found');
  const all = listProducts();
  const related = (product.related || []).map((r) => all.find((p) => p.id === r)).filter(Boolean);
  for (const p of all) if (related.length < 4 && p.id !== product.id && p.category === product.category && !related.includes(p)) related.push(p);
  // Suggest a matching workshop (slide 07: each product page recommends a kit or workshop)
  const workshop = content.workshops().workshops.find((w) => (product.related || []).includes(w.id)) || content.workshops().workshops[0];
  sendJson(res, 200, { product, related: related.slice(0, 4), reviews: productReviews(product.id), workshop: { id: workshop.id, name: workshop.name, price: workshop.price } });
});

router.post('/api/products/:slug/reviews', async (req, res, { params }) => {
  rateLimit(req, 'review', { limit: 5, windowMs: 3600_000 });
  const product = getProduct(params.slug);
  if (!product) throw notFound();
  const body = await readJson(req);
  const v = validate(body).string('author', { min: 2, max: 60 }).int('rating', { min: 1, max: 5 }).text('body', { required: true, max: 1000 }).done();
  if (!v.body || v.body.length < 10) throw badRequest('validation_failed', 'Please write a little more.', { fields: { body: 'too_short' } });
  addReview({ productId: product.id, ...v }, id('rev_'));
  sendJson(res, 201, { ok: true, moderated: true });
});

// ---------- Bookings: workshops, tables, events ---------------------------------
router.get('/api/workshops', (req, res, { url }) => {
  const from = url.searchParams.get('from') || todayInBahrain();
  const sessions = listWorkshopSessions({ from, to: addDays(from, Number(url.searchParams.get('days') || 42)), workshopId: url.searchParams.get('workshop') || undefined });
  sendJson(res, 200, { workshops: content.workshops().workshops.map(({ schedule, ...w }) => w), sessions });
});

router.get('/api/table/projects', (req, res) => {
  const cfg = content.bookingConfig().table;
  sendJson(res, 200, { projects: content.tableProjects(), maxGuests: cfg.maxGuestsPerBooking });
});

router.get('/api/table/calendar', (req, res, { url }) => {
  const guests = Math.max(1, Math.min(20, Number(url.searchParams.get('guests') || 1)));
  sendJson(res, 200, { days: tableCalendar(30, guests) });
});

router.get('/api/table/slots', (req, res, { url }) => {
  const date = url.searchParams.get('date') || '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw badRequest('invalid_date', 'Invalid date');
  const guests = Math.max(1, Math.min(20, Number(url.searchParams.get('guests') || 1)));
  sendJson(res, 200, { date, slots: tableDay(date, guests) });
});

router.get('/api/events', (req, res) => sendJson(res, 200, content.events()));

router.post('/api/holds', async (req, res) => {
  rateLimit(req, 'holds', { limit: 40, windowMs: 10 * 60_000 });
  const body = await readJson(req);
  const max = body.kind === 'table' ? content.bookingConfig().table.maxGuestsPerBooking : 20;
  const v = validate(body).oneOf('kind', ['workshop', 'table']).int('guests', { min: 1, max })
    .string('sessionId', { required: body.kind === 'workshop', max: 60 })
    .string('projectId', { required: body.kind === 'table', max: 60 })
    .date('date', { required: body.kind === 'table', notPast: true })
    .string('time', { required: body.kind === 'table', pattern: /^\d{2}:\d{2}$/ })
    .string('replaceHoldId', { required: false, max: 80 })
    .done();
  const hold = createHold(v, v.replaceHoldId || null);
  sendJson(res, 201, hold);
});

router.delete('/api/holds/:id', (req, res, { params }) => {
  releaseHold(params.id);
  sendJson(res, 200, { ok: true });
});

router.post('/api/enquiries', async (req, res) => {
  rateLimit(req, 'enquiry', { limit: 6, windowMs: 3600_000 });
  const body = await readJson(req);
  if (body.website) return sendJson(res, 201, { ok: true, reference: 'MH-EV-OK' }); // honeypot
  const ev = content.events();
  const v = validate(body)
    .string('name', { min: 2, max: 80 }).email('email').phone('phone')
    .oneOf('eventType', ev.occasions.map((o) => o.id))
    .oneOf('packageId', ['', ...ev.packages.map((p) => p.id)], { required: false })
    .date('preferredDate', { notPast: true })
    .int('guests', { min: 2, max: 200 })
    .oneOf('location', ['studio', 'external'])
    .string('locationDetails', { required: body.location === 'external', min: 3, max: 160 })
    .text('requirements', { max: 1500 })
    .oneOf('lang', ['en', 'ar'], { required: false })
    .done();
  const e = { id: id('enq_'), reference: reference('MH-EV'), name: v.name, email: v.email, phone: v.phone, event_type: v.eventType, package_id: v.packageId || null,
    preferred_date: v.preferredDate, guests: v.guests, location: v.location, location_details: v.locationDetails || null, requirements: v.requirements || null, lang: v.lang || 'en' };
  run(`INSERT INTO enquiries (id, reference, name, email, phone, event_type, package_id, preferred_date, guests, location, location_details, requirements, lang)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, e.id, e.reference, e.name, e.email, e.phone, e.event_type, e.package_id, e.preferred_date, e.guests, e.location, e.location_details, e.requirements, e.lang);
  const mails = enquiryEmails(e);
  await Promise.allSettled([
    sendEmail({ to: e.email, ...mails.customer }),
    sendEmail({ to: config.email.studioInbox, replyTo: e.email, ...mails.studio })
  ]);
  sendJson(res, 201, { ok: true, reference: e.reference });
});

router.post('/api/newsletter', async (req, res) => {
  rateLimit(req, 'newsletter', { limit: 5, windowMs: 3600_000 });
  const v = validate(await readJson(req)).email('email').oneOf('lang', ['en', 'ar'], { required: false }).done();
  run('INSERT OR IGNORE INTO newsletter (email, lang) VALUES (?, ?)', v.email, v.lang || 'en');
  sendJson(res, 201, { ok: true });
});

// ---------- Cart, checkout, payments -------------------------------------------
router.post('/api/cart/quote', async (req, res) => {
  rateLimit(req, 'quote', { limit: 240, windowMs: 10 * 60_000 });
  const body = await readJson(req, 128 * 1024);
  sendJson(res, 200, quote(body.items, { promoCode: body.promoCode, giftWrap: body.giftWrap === true, fulfilment: body.fulfilment }));
});

router.post('/api/orders', async (req, res) => {
  rateLimit(req, 'orders', { limit: 15, windowMs: 10 * 60_000 });
  const body = await readJson(req, 128 * 1024);
  const customer = currentCustomer(req);
  const result = await createOrder(body, { customerId: customer?.id });
  sendJson(res, 201, result);
});

router.get('/api/orders/:ref', async (req, res, { params, url }) => {
  rateLimit(req, 'order-status', { limit: 120, windowMs: 10 * 60_000 });
  sendJson(res, 200, await verifyOrder(params.ref, url.searchParams.get('t')));
});

router.post('/api/payments/webhook/:provider', async (req, res, { params }) => {
  const body = await readJson(req, 256 * 1024).catch(() => ({}));
  if (params.provider !== config.payment.provider) throw notFound();
  await handleWebhook(params.provider, body.id);
  sendJson(res, 200, { received: true });
});

// Test-mode payment page support (refused unless the test provider is active)
router.get('/api/payments/test/:id', (req, res, { params }) => {
  getProvider('test'); // throws in production unless explicitly allowed
  if (config.payment.provider !== 'test') throw notFound();
  const p = testProvider.getForPage(params.id);
  if (!p) throw notFound();
  sendJson(res, 200, { id: p.id, amountFils: p.amount_fils, method: p.method, status: p.status, reference: p.reference });
});

router.post('/api/payments/test/:id', async (req, res, { params }) => {
  if (config.payment.provider !== 'test') throw notFound();
  getProvider('test');
  const v = validate(await readJson(req)).oneOf('outcome', ['approve', 'decline', 'cancel', 'pending']).done();
  const changed = testProvider.setOutcome(params.id, v.outcome);
  sendJson(res, 200, { ok: changed });
});

// ---------- Accounts (optional) --------------------------------------------------
router.post('/api/auth/register', async (req, res) => {
  rateLimit(req, 'auth', { limit: 10, windowMs: 15 * 60_000 });
  const v = validate(await readJson(req)).string('name', { min: 2, max: 80 }).email('email').phone('phone', { required: false })
    .string('password', { min: 8, max: 200, trim: false }).done();
  const { cookie, customer } = register(v);
  sendJson(res, 201, { customer }, { 'Set-Cookie': cookie });
});

router.post('/api/auth/login', async (req, res) => {
  rateLimit(req, 'auth', { limit: 10, windowMs: 15 * 60_000 });
  const v = validate(await readJson(req)).email('email').string('password', { min: 1, max: 200, trim: false }).done();
  const { cookie, customer } = login(v);
  sendJson(res, 200, { customer }, { 'Set-Cookie': cookie });
});

router.post('/api/auth/logout', (req, res) => sendJson(res, 200, { ok: true }, { 'Set-Cookie': logout(req) }));

router.get('/api/auth/me', (req, res) => {
  const customer = currentCustomer(req);
  sendJson(res, 200, { customer, orders: customer ? ordersForCustomer(customer.id) : [] });
});

// ---------- Admin (Bearer ADMIN_TOKEN) ------------------------------------------
function requireAdmin(req) {
  rateLimit(req, 'admin', { limit: 120, windowMs: 10 * 60_000 });
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!config.adminToken) throw new HttpError(503, 'admin_disabled', 'Set ADMIN_TOKEN in .env to enable the admin area.');
  if (!token || !safeEqual(token, config.adminToken)) throw new HttpError(401, 'unauthorised', 'Invalid admin token.');
}

router.get('/api/admin/overview', (req, res) => {
  requireAdmin(req);
  ensureSessions();
  const sessions = all(`SELECT s.*, (SELECT COALESCE(SUM(guests),0) FROM bookings b WHERE b.session_id = s.id AND b.status='confirmed') AS booked
    FROM workshop_sessions s WHERE s.date >= ? ORDER BY s.date, s.time LIMIT 200`, todayInBahrain());
  sendJson(res, 200, {
    orders: all('SELECT reference, status, payment_method, payment_provider, payment_status, totals_json, customer_json, created_at, paid_at FROM orders ORDER BY created_at DESC LIMIT 100')
      .map((o) => ({ ...o, totals: JSON.parse(o.totals_json), customer: JSON.parse(o.customer_json), totals_json: undefined, customer_json: undefined })),
    bookings: all(`SELECT b.*, o.reference FROM bookings b JOIN orders o ON o.id = b.order_id WHERE b.date >= ? ORDER BY b.date, b.time LIMIT 200`, todayInBahrain()),
    enquiries: all('SELECT * FROM enquiries ORDER BY created_at DESC LIMIT 100'),
    sessions,
    blockedDates: all('SELECT * FROM blocked_dates WHERE date >= ? ORDER BY date', todayInBahrain()),
    reviews: all('SELECT * FROM reviews WHERE approved = 0 ORDER BY created_at DESC LIMIT 50'),
    workshops: content.workshops().workshops.map((w) => ({ id: w.id, name: w.name.en, capacity: w.capacity, price: w.price }))
  });
});

router.post('/api/admin/sessions', async (req, res) => {
  requireAdmin(req);
  const v = validate(await readJson(req)).oneOf('workshopId', content.workshops().workshops.map((w) => w.id))
    .date('date', { notPast: true }).string('time', { pattern: /^\d{2}:\d{2}$/ }).int('capacity', { min: 1, max: 100 }).done();
  const w = content.workshops().workshops.find((x) => x.id === v.workshopId);
  const sid = id('ws_');
  const r = run(`INSERT OR IGNORE INTO workshop_sessions (id, workshop_id, date, time, capacity, price_fils, created_by) VALUES (?, ?, ?, ?, ?, ?, 'admin')`,
    sid, w.id, v.date, v.time, v.capacity, toFils(w.price));
  if (!r.changes) throw new HttpError(409, 'session_exists', 'A session already exists at this time.');
  sendJson(res, 201, { id: sid });
});

router.patch('/api/admin/sessions/:id', async (req, res, { params }) => {
  requireAdmin(req);
  const body = await readJson(req);
  const v = validate(body).int('capacity', { required: false, min: 0, max: 100 }).oneOf('status', ['open', 'cancelled'], { required: false }).done();
  transaction(() => {
    const s = get('SELECT * FROM workshop_sessions WHERE id = ?', params.id);
    if (!s) throw notFound();
    if (v.capacity !== undefined) {
      const booked = get("SELECT COALESCE(SUM(guests),0) n FROM bookings WHERE session_id = ? AND status='confirmed'", s.id).n;
      if (v.capacity < booked) throw new HttpError(409, 'capacity_below_bookings', `Capacity cannot be lower than the ${booked} seats already booked.`);
      run('UPDATE workshop_sessions SET capacity = ? WHERE id = ?', v.capacity, s.id);
    }
    if (v.status) run('UPDATE workshop_sessions SET status = ? WHERE id = ?', v.status, s.id);
  });
  sendJson(res, 200, { ok: true });
});

router.post('/api/admin/blocked-dates', async (req, res) => {
  requireAdmin(req);
  const v = validate(await readJson(req)).date('date').string('reason', { required: false, max: 120 }).done();
  run('INSERT OR REPLACE INTO blocked_dates (date, reason) VALUES (?, ?)', v.date, v.reason || null);
  sendJson(res, 201, { ok: true });
});

router.delete('/api/admin/blocked-dates/:date', (req, res, { params }) => {
  requireAdmin(req);
  run('DELETE FROM blocked_dates WHERE date = ?', params.date);
  sendJson(res, 200, { ok: true });
});

router.patch('/api/admin/enquiries/:id', async (req, res, { params }) => {
  requireAdmin(req);
  const v = validate(await readJson(req)).oneOf('status', ['new', 'contacted', 'confirmed', 'declined']).done();
  run('UPDATE enquiries SET status = ? WHERE id = ?', v.status, params.id);
  sendJson(res, 200, { ok: true });
});

router.patch('/api/admin/reviews/:id', async (req, res, { params }) => {
  requireAdmin(req);
  const v = validate(await readJson(req)).oneOf('action', ['approve', 'delete']).done();
  if (v.action === 'approve') run('UPDATE reviews SET approved = 1 WHERE id = ?', params.id);
  else run('DELETE FROM reviews WHERE id = ?', params.id);
  sendJson(res, 200, { ok: true });
});

router.patch('/api/admin/products/:id/stock', async (req, res, { params }) => {
  requireAdmin(req);
  const body = await readJson(req);
  const stock = body.stock === null ? null : validate(body).int('stock', { min: 0, max: 100000 }).done().stock;
  const r = run('UPDATE products SET stock = ? WHERE id = ?', stock, params.id);
  if (!r.changes) throw notFound();
  sendJson(res, 200, { ok: true });
});
