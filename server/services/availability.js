// Live availability for workshops and studio tables, with short-lived seat holds.
// All capacity checks happen inside IMMEDIATE transactions, so two customers can never
// take the same last seat (prevents double booking / overbooking).
import { all, get, run, transaction } from '../lib/db.js';
import { conflict, badRequest, notFound, id } from '../lib/http.js';
import { content, toFils } from './content.js';
import { todayInBahrain, addDays, weekday } from '../lib/validate.js';

export const slotStart = (date, time) => Date.parse(`${date}T${time}:00+03:00`);

// ---- Workshop sessions --------------------------------------------------------
let ensuredFor = '';
export function ensureSessions(force = false) {
  const today = todayInBahrain();
  const { workshops, horizonDays = 42 } = content.workshops();
  const key = today + JSON.stringify(workshops).length;
  if (!force && ensuredFor === key) return;
  transaction((db) => {
    const insert = db.prepare(`INSERT OR IGNORE INTO workshop_sessions (id, workshop_id, date, time, capacity, price_fils) VALUES (?, ?, ?, ?, ?, ?)`);
    for (let i = 0; i <= horizonDays; i++) {
      const date = addDays(today, i);
      const wd = weekday(date);
      for (const w of workshops) {
        for (const rule of w.schedule || []) {
          if (rule.weekday !== wd) continue;
          for (const time of rule.times) insert.run(id('ws_'), w.id, date, time, w.capacity, toFils(w.price));
        }
      }
    }
    // Keep upcoming scheduled sessions in step with the current workshop price.
    const reprice = db.prepare(`UPDATE workshop_sessions SET price_fils = ? WHERE workshop_id = ? AND created_by = 'schedule' AND date >= ?`);
    for (const w of workshops) reprice.run(toFils(w.price), w.id, today);
  });
  ensuredFor = key;
}

function activeHoldsSql(kind) {
  return `SELECT COALESCE(SUM(guests),0) AS n FROM holds WHERE kind = '${kind}' AND expires_at > ? AND (? IS NULL OR id <> ?)`;
}

export function seatsTakenForSession(sessionId, excludeHoldId = null) {
  const booked = get(`SELECT COALESCE(SUM(guests),0) AS n FROM bookings WHERE kind='workshop' AND session_id = ? AND status='confirmed'`, sessionId).n;
  const held = get(activeHoldsSql('workshop') + ' AND session_id = ?',Date.now(), excludeHoldId, excludeHoldId, sessionId).n;
  return booked + held;
}

export function seatsTakenForTable(date, time, excludeHoldId = null) {
  const booked = get(`SELECT COALESCE(SUM(guests),0) AS n FROM bookings WHERE kind='table' AND date = ? AND time = ? AND status='confirmed'`, date, time).n;
  const held = get(activeHoldsSql('table') + ' AND date = ? AND time = ?', Date.now(), excludeHoldId, excludeHoldId, date, time).n;
  return booked + held;
}

function isBlocked(date) { return !!get('SELECT 1 FROM blocked_dates WHERE date = ?', date); }

function decorateSession(s, w) {
  const taken = seatsTakenForSession(s.id);
  const remaining = Math.max(0, s.capacity - taken);
  const past = slotStart(s.date, s.time) <= Date.now();
  return {
    id: s.id, workshopId: s.workshop_id, date: s.date, time: s.time, capacity: s.capacity,
    priceFils: s.price_fils, remaining, status: s.status,
    bookable: s.status === 'open' && !past && remaining > 0 && !isBlocked(s.date),
    durationMinutes: w?.durationMinutes
  };
}

export function listWorkshopSessions({ from, to, workshopId } = {}) {
  ensureSessions();
  const start = from || todayInBahrain();
  const end = to || addDays(start, 42);
  const byId = new Map(content.workshops().workshops.map((w) => [w.id, w]));
  const rows = all(`SELECT * FROM workshop_sessions WHERE date BETWEEN ? AND ? AND (? IS NULL OR workshop_id = ?) AND status = 'open' ORDER BY date, time`,
    start, end, workshopId || null, workshopId || null);
  return rows.filter((r) => byId.has(r.workshop_id)).map((r) => decorateSession(r, byId.get(r.workshop_id)))
    .filter((s) => slotStart(s.date, s.time) > Date.now());
}

export function getSession(sessionId) {
  const s = get('SELECT * FROM workshop_sessions WHERE id = ?', sessionId);
  if (!s) return null;
  const w = content.workshops().workshops.find((x) => x.id === s.workshop_id);
  return w ? { ...decorateSession(s, w), workshop: w } : null;
}

// ---- Studio tables ------------------------------------------------------------
export function tableDay(date, guests = 1) {
  const cfg = content.bookingConfig().table;
  const today = todayInBahrain();
  const tooFar = date > addDays(today, cfg.bookAheadDays);
  const times = cfg.openingHours[String(weekday(date))] || [];
  const blocked = isBlocked(date);
  return times.map((time) => {
    const remaining = Math.max(0, cfg.seatsPerSlot - seatsTakenForTable(date, time));
    const soon = slotStart(date, time) < Date.now() + cfg.minNoticeMinutes * 60_000;
    return { time, remaining, bookable: !blocked && !tooFar && date >= today && !soon && remaining >= guests };
  });
}

export function tableCalendar(days = 30, guests = 1) {
  const today = todayInBahrain();
  const out = [];
  for (let i = 0; i < days; i++) {
    const date = addDays(today, i);
    const slots = tableDay(date, guests);
    out.push({ date, open: slots.length > 0, available: slots.some((s) => s.bookable) });
  }
  return out;
}

// ---- Holds -------------------------------------------------------------------
/**
 * Reserve seats for a cart item. If replaceHoldId is given (editing a booking), that hold's seats
 * are excluded from the capacity check and the old hold is released in the same transaction.
 */
export function createHold(input, replaceHoldId = null) {
  const cfg = content.bookingConfig();
  const ttl = cfg.holdMinutes * 60_000;
  return transaction(() => {
    const now = Date.now();
    run('DELETE FROM holds WHERE expires_at < ? AND order_id IS NULL', now - 24 * 3600_000);
    let hold;
    if (input.kind === 'workshop') {
      const s = get('SELECT * FROM workshop_sessions WHERE id = ?', input.sessionId);
      if (!s) throw notFound('session_not_found', 'This workshop session no longer exists.');
      if (s.status !== 'open' || isBlocked(s.date)) throw conflict('session_unavailable', 'This session is no longer available.');
      if (slotStart(s.date, s.time) <= now) throw conflict('session_started', 'This session has already started.');
      const remaining = s.capacity - seatsTakenForSession(s.id, replaceHoldId);
      if (input.guests > remaining) throw conflict('not_enough_seats', 'Not enough seats left for this session.', { remaining: Math.max(0, remaining) });
      hold = { kind: 'workshop', session_id: s.id, project_id: null, date: s.date, time: s.time };
    } else if (input.kind === 'table') {
      const project = content.tableProjects().find((p) => p.id === input.projectId);
      if (!project) throw badRequest('invalid_project', 'Please choose a project.');
      const tcfg = cfg.table;
      if (input.guests > tcfg.maxGuestsPerBooking) throw badRequest('too_many_guests', `For more than ${tcfg.maxGuestsPerBooking} guests please send an event enquiry.`);
      const slot = (tcfg.openingHours[String(weekday(input.date))] || []).includes(input.time);
      if (!slot || isBlocked(input.date)) throw conflict('slot_unavailable', 'This time is not available.');
      if (slotStart(input.date, input.time) < now + tcfg.minNoticeMinutes * 60_000) throw conflict('slot_too_soon', 'This time is too soon to book online.');
      if (input.date > addDays(todayInBahrain(), tcfg.bookAheadDays)) throw conflict('slot_too_far', 'This date is not open for bookings yet.');
      const remaining = tcfg.seatsPerSlot - seatsTakenForTable(input.date, input.time, replaceHoldId);
      if (input.guests > remaining) throw conflict('not_enough_seats', 'Not enough seats left at this time.', { remaining: Math.max(0, remaining) });
      hold = { kind: 'table', session_id: null, project_id: project.id, date: input.date, time: input.time };
    } else {
      throw badRequest('invalid_kind', 'Unknown booking type.');
    }
    if (replaceHoldId) run('DELETE FROM holds WHERE id = ? AND order_id IS NULL', replaceHoldId);
    const holdId = id('hold_', 18);
    run(`INSERT INTO holds (id, kind, session_id, project_id, date, time, guests, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      holdId, hold.kind, hold.session_id, hold.project_id, hold.date, hold.time, input.guests, now + ttl, now);
    return { holdId, expiresAt: now + ttl, ...hold, guests: input.guests };
  });
}

export function releaseHold(holdId) {
  run('DELETE FROM holds WHERE id = ? AND order_id IS NULL', holdId);
}

export function getHold(holdId) {
  return get('SELECT * FROM holds WHERE id = ?', holdId);
}

/**
 * Called inside the order transaction. Re-validates a hold; if it expired, tries to re-acquire
 * the same seats (only succeeds if they are still free). Returns the refreshed hold row.
 */
export function revalidateHoldInTx(holdId, expected, orderId, ttlMs) {
  const now = Date.now();
  const h = get('SELECT * FROM holds WHERE id = ?', holdId);
  if (h && h.order_id && h.order_id !== orderId) {
    // Hold belongs to another (unfinished) order from the same cart — release it from that order.
    run('UPDATE holds SET order_id = NULL WHERE id = ?', holdId);
  }
  const guests = expected.guests;
  if (expected.kind === 'workshop') {
    const s = get('SELECT * FROM workshop_sessions WHERE id = ?', expected.sessionId);
    if (!s || s.status !== 'open' || isBlocked(s.date) || slotStart(s.date, s.time) <= now) throw conflict('session_unavailable', 'A workshop in your cart is no longer available.', { holdId });
    const remaining = s.capacity - seatsTakenForSession(s.id, holdId);
    if (guests > remaining) throw conflict('not_enough_seats', 'A workshop in your cart no longer has enough seats.', { holdId, remaining: Math.max(0, remaining) });
  } else {
    const cfg = content.bookingConfig().table;
    const valid = (cfg.openingHours[String(weekday(expected.date))] || []).includes(expected.time) && !isBlocked(expected.date) && slotStart(expected.date, expected.time) > now;
    if (!valid) throw conflict('slot_unavailable', 'A studio booking in your cart is no longer available.', { holdId });
    const remaining = cfg.seatsPerSlot - seatsTakenForTable(expected.date, expected.time, holdId);
    if (guests > remaining) throw conflict('not_enough_seats', 'A studio time in your cart no longer has enough seats.', { holdId, remaining: Math.max(0, remaining) });
  }
  run('DELETE FROM holds WHERE id = ?', holdId);
  run(`INSERT INTO holds (id, kind, session_id, project_id, date, time, guests, order_id, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    holdId, expected.kind, expected.sessionId || null, expected.projectId || null, expected.date, expected.time, guests, orderId, now + ttlMs, now);
}
