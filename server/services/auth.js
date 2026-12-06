// Optional customer accounts (guest checkout stays the default).
// Passwords are hashed with scrypt; sessions are random IDs in HttpOnly, SameSite=Lax cookies.
import { scryptSync, randomBytes, timingSafeEqual } from 'node:crypto';
import { get, run } from '../lib/db.js';
import { id, conflict, HttpError, parseCookies, cookie } from '../lib/http.js';
import { config } from '../lib/env.js';

const SESSION_DAYS = 30;
const COOKIE = 'mh_session';

export function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export function verifyPassword(password, stored) {
  if (!stored?.startsWith('scrypt$')) return false;
  const [, saltB64, hashB64] = stored.split('$');
  const expected = Buffer.from(hashB64, 'base64');
  const actual = scryptSync(password, Buffer.from(saltB64, 'base64'), expected.length, { N: 16384, r: 8, p: 1 });
  return timingSafeEqual(expected, actual);
}

function startSession(customerId) {
  const sid = id('', 32);
  run('INSERT INTO sessions (id, customer_id, expires_at) VALUES (?, ?, ?)', sid, customerId, Date.now() + SESSION_DAYS * 86400_000);
  return cookie(COOKIE, sid, { maxAge: SESSION_DAYS * 86400, secure: config.isProduction });
}

export function register({ name, email, phone, password }) {
  const existing = get('SELECT * FROM customers WHERE email = ?', email);
  if (existing?.password_hash) throw conflict('email_taken', 'An account with this email already exists. Please sign in.');
  const hash = hashPassword(password);
  let customerId;
  if (existing) { // guest who ordered before now creates an account
    customerId = existing.id;
    run('UPDATE customers SET name = ?, phone = ?, password_hash = ? WHERE id = ?', name, phone || existing.phone, hash, customerId);
  } else {
    customerId = id('cus_');
    run('INSERT INTO customers (id, email, name, phone, password_hash) VALUES (?, ?, ?, ?, ?)', customerId, email, name, phone || null, hash);
  }
  return { cookie: startSession(customerId), customer: publicCustomer(get('SELECT * FROM customers WHERE id = ?', customerId)) };
}

export function login({ email, password }) {
  const c = get('SELECT * FROM customers WHERE email = ?', email);
  // Always run a hash comparison to keep timing similar for unknown emails.
  const ok = c?.password_hash ? verifyPassword(password, c.password_hash) : (verifyPassword(password, hashPassword('x')), false);
  if (!ok) throw new HttpError(401, 'invalid_credentials', 'Email or password is incorrect.');
  return { cookie: startSession(c.id), customer: publicCustomer(c) };
}

export function logout(req) {
  const sid = parseCookies(req)[COOKIE];
  if (sid) run('DELETE FROM sessions WHERE id = ?', sid);
  return cookie(COOKIE, '', { maxAge: 0, secure: config.isProduction });
}

export function currentCustomer(req) {
  const sid = parseCookies(req)[COOKIE];
  if (!sid) return null;
  const row = get('SELECT c.* FROM sessions s JOIN customers c ON c.id = s.customer_id WHERE s.id = ? AND s.expires_at > ?', sid, Date.now());
  return row ? publicCustomer(row) : null;
}

const publicCustomer = (c) => ({ id: c.id, name: c.name, email: c.email, phone: c.phone });
