// Minimal studio admin: bookings, workshop capacity & extra sessions, blocked dates, enquiries, orders, reviews.
import { esc, toast } from '../core/ui.js?v=20261208b';
import { initI18n } from '../core/i18n.js?v=20261208b';

await initI18n();
const KEY = 'mh.admin';
const $ = (s) => document.querySelector(s);
let token = sessionStorage.getItem(KEY) || '';
let data = null;
let tab = 'bookings';
const bd = (fils) => `BD ${(fils / 1000).toFixed(3)}`;

async function call(path, method = 'GET', body) {
  const res = await fetch(path, { method, headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json?.error?.message || `Error ${res.status}`);
  return json;
}

const table = (head, rows) => `<div class="table-wrap"><table><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.length ? rows.join('') : `<tr><td colspan="${head.length}" class="muted">Nothing here yet.</td></tr>`}</tbody></table></div>`;

function render() {
  document.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('is-active', b.dataset.tab === tab));
  const el = $('[data-panel]');
  const wsName = (id) => data.workshops.find((w) => w.id === id)?.name || id;
  if (tab === 'bookings') {
    el.innerHTML = `<h2>Upcoming confirmed bookings</h2>` + table(['Date', 'Time', 'Type', 'Workshop / project', 'Guests', 'Customer', 'Order'],
      data.bookings.map((b) => `<tr><td>${b.date}</td><td>${b.time}</td><td>${b.kind}</td><td>${esc(b.kind === 'workshop' ? wsName(data.sessions.find((s) => s.id === b.session_id)?.workshop_id) : b.project_id)}</td><td>${b.guests}</td><td>${esc(b.customer_email)}</td><td class="mono">${b.reference}</td></tr>`));
  }
  if (tab === 'sessions') {
    el.innerHTML = `<h2>Workshop sessions</h2>
      <p class="small muted">Weekly sessions come from data/bookings/workshops.json. Add one-off sessions, change capacity or cancel a session here.</p>
      <form class="inline-form" data-add-session>
        <div class="field"><label>Workshop</label><select class="select" name="workshopId">${data.workshops.map((w) => `<option value="${w.id}">${esc(w.name)}</option>`).join('')}</select></div>
        <div class="field"><label>Date</label><input class="input" type="date" name="date" required></div>
        <div class="field"><label>Time</label><input class="input" type="time" name="time" required></div>
        <div class="field"><label>Capacity</label><input class="input" type="number" name="capacity" min="1" max="100" value="8" required></div>
        <button class="btn btn--shop btn--sm" type="submit">Add session</button>
      </form>` + table(['Date', 'Time', 'Workshop', 'Booked', 'Capacity', 'Status', ''],
      data.sessions.map((s) => `<tr><td>${s.date}</td><td>${s.time}</td><td>${esc(wsName(s.workshop_id))}</td><td>${s.booked}</td>
        <td><input class="input" style="min-height:36px;width:80px" type="number" min="${s.booked}" value="${s.capacity}" data-cap="${s.id}"></td><td>${s.status}</td>
        <td><button class="btn btn--ghost btn--sm" data-toggle="${s.id}" data-status="${s.status === 'open' ? 'cancelled' : 'open'}">${s.status === 'open' ? 'Cancel' : 'Re-open'}</button></td></tr>`));
  }
  if (tab === 'orders') {
    el.innerHTML = `<h2>Orders</h2>` + table(['Created (UTC)', 'Reference', 'Customer', 'Total', 'Method', 'Status', 'Provider'],
      data.orders.map((o) => `<tr><td>${o.created_at}</td><td class="mono">${o.reference}</td><td>${esc(o.customer.name)}<br><small>${esc(o.customer.email)} · ${esc(o.customer.phone)}</small></td><td>${bd(o.totals.totalFils)}</td><td>${o.payment_method}</td><td>${o.status}<br><small>${esc(o.payment_status || '')}</small></td><td>${o.payment_provider === 'test' ? '<span class="badge badge--test">TEST</span>' : o.payment_provider}</td></tr>`));
  }
  if (tab === 'enquiries') {
    el.innerHTML = `<h2>Event enquiries</h2>` + table(['Received (UTC)', 'Ref', 'Name / contact', 'Event', 'Date', 'Guests', 'Location', 'Notes', 'Status'],
      data.enquiries.map((q) => `<tr><td>${q.created_at}</td><td class="mono">${q.reference}</td><td>${esc(q.name)}<br><small>${esc(q.email)} · ${esc(q.phone)}</small></td><td>${esc(q.event_type)}${q.package_id ? `<br><small>${esc(q.package_id)}</small>` : ''}</td><td>${q.preferred_date}</td><td>${q.guests}</td><td>${esc(q.location)}${q.location_details ? `<br><small>${esc(q.location_details)}</small>` : ''}</td><td>${esc(q.requirements || '')}</td>
        <td><select class="select" style="min-height:36px" data-enq="${q.id}">${['new', 'contacted', 'confirmed', 'declined'].map((s) => `<option ${s === q.status ? 'selected' : ''}>${s}</option>`).join('')}</select></td></tr>`));
  }
  if (tab === 'dates') {
    el.innerHTML = `<h2>Blocked dates</h2><p class="small muted">No workshops or table bookings can be made on a blocked date (holidays, private events, maintenance).</p>
      <form class="inline-form" data-block><div class="field"><label>Date</label><input class="input" type="date" name="date" required></div><div class="field"><label>Reason</label><input class="input" name="reason" maxlength="120"></div><button class="btn btn--shop btn--sm">Block date</button></form>` +
      table(['Date', 'Reason', ''], data.blockedDates.map((d) => `<tr><td>${d.date}</td><td>${esc(d.reason || '')}</td><td><button class="btn btn--ghost btn--sm" data-unblock="${d.date}">Remove</button></td></tr>`));
  }
  if (tab === 'reviews') {
    el.innerHTML = `<h2>Reviews awaiting approval</h2>` + table(['Product', 'Author', 'Rating', 'Review', ''],
      data.reviews.map((r) => `<tr><td>${esc(r.product_id)}</td><td>${esc(r.author)}</td><td>${'★'.repeat(r.rating)}</td><td>${esc(r.body)}</td><td><button class="btn btn--shop btn--sm" data-review="${r.id}" data-action="approve">Approve</button> <button class="btn btn--ghost btn--sm" data-review="${r.id}" data-action="delete">Delete</button></td></tr>`));
  }
}

async function load() {
  try { data = await call('/api/admin/overview'); $('[data-login]').hidden = true; $('[data-dashboard]').hidden = false; render(); }
  catch (e) { sessionStorage.removeItem(KEY); token = ''; $('[data-login]').hidden = false; $('[data-dashboard]').hidden = true; if (e.message) toast(e.message, { type: 'error' }); }
}

$('[data-login]').addEventListener('submit', (e) => { e.preventDefault(); token = $('#tok').value; sessionStorage.setItem(KEY, token); load(); });
document.addEventListener('click', async (e) => {
  const tb = e.target.closest('[data-tab]'); if (tb) { tab = tb.dataset.tab; render(); }
  if (e.target.closest('[data-logout]')) { sessionStorage.removeItem(KEY); location.reload(); }
  const tg = e.target.closest('[data-toggle]');
  try {
    if (tg) { await call(`/api/admin/sessions/${tg.dataset.toggle}`, 'PATCH', { status: tg.dataset.status }); await load(); toast('Session updated'); }
    const ub = e.target.closest('[data-unblock]'); if (ub) { await call(`/api/admin/blocked-dates/${ub.dataset.unblock}`, 'DELETE'); await load(); }
    const rv = e.target.closest('[data-review]'); if (rv) { await call(`/api/admin/reviews/${rv.dataset.review}`, 'PATCH', { action: rv.dataset.action }); await load(); }
  } catch (err) { toast(err.message, { type: 'error' }); }
});
document.addEventListener('change', async (e) => {
  try {
    if (e.target.matches('[data-cap]')) { await call(`/api/admin/sessions/${e.target.dataset.cap}`, 'PATCH', { capacity: Number(e.target.value) }); toast('Capacity saved'); }
    if (e.target.matches('[data-enq]')) { await call(`/api/admin/enquiries/${e.target.dataset.enq}`, 'PATCH', { status: e.target.value }); toast('Status saved'); }
  } catch (err) { toast(err.message, { type: 'error' }); await load(); }
});
document.addEventListener('submit', async (e) => {
  const f = e.target;
  if (!f.matches('[data-add-session], [data-block]')) return;
  e.preventDefault();
  const body = Object.fromEntries(new FormData(f));
  if (body.capacity) body.capacity = Number(body.capacity);
  try { await call(f.matches('[data-block]') ? '/api/admin/blocked-dates' : '/api/admin/sessions', 'POST', body); await load(); toast('Saved'); }
  catch (err) { toast(err.message, { type: 'error' }); }
});
if (token) load();
