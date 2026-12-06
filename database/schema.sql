-- Mosaic House database schema (SQLite). Money is stored in fils (1 BHD = 1000 fils).
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS products (
  id            TEXT PRIMARY KEY,
  slug          TEXT UNIQUE NOT NULL,
  category      TEXT NOT NULL,
  price_fils    INTEGER NOT NULL,
  stock         INTEGER,               -- NULL = made to order / not tracked
  active        INTEGER NOT NULL DEFAULT 1,
  data_json     TEXT NOT NULL,          -- full bilingual record from data/catalog/products.json
  updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS workshop_sessions (
  id            TEXT PRIMARY KEY,
  workshop_id   TEXT NOT NULL,          -- matches data/bookings/workshops.json
  date          TEXT NOT NULL,          -- YYYY-MM-DD (Asia/Bahrain)
  time          TEXT NOT NULL,          -- HH:MM
  capacity      INTEGER NOT NULL,
  price_fils    INTEGER NOT NULL,
  status        TEXT NOT NULL DEFAULT 'open',  -- open | cancelled
  created_by    TEXT NOT NULL DEFAULT 'schedule',
  UNIQUE (workshop_id, date, time)
);

CREATE TABLE IF NOT EXISTS blocked_dates (
  date          TEXT PRIMARY KEY,
  reason        TEXT
);

-- A hold reserves seats for a short time while the booking sits in a cart / at payment.
CREATE TABLE IF NOT EXISTS holds (
  id            TEXT PRIMARY KEY,       -- unguessable token, also used by the browser cart
  kind          TEXT NOT NULL,          -- workshop | table
  session_id    TEXT,                   -- workshop_sessions.id (workshops)
  project_id    TEXT,                   -- table projects
  date          TEXT NOT NULL,
  time          TEXT NOT NULL,
  guests        INTEGER NOT NULL,
  order_id      TEXT,
  expires_at    INTEGER NOT NULL,       -- epoch ms
  created_at    INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS holds_slot ON holds(kind, date, time);

CREATE TABLE IF NOT EXISTS customers (
  id            TEXT PRIMARY KEY,
  email         TEXT UNIQUE NOT NULL,
  name          TEXT NOT NULL,
  phone         TEXT,
  password_hash TEXT,                   -- NULL for guest customers
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  id            TEXT PRIMARY KEY,
  customer_id   TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  expires_at    INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS orders (
  id            TEXT PRIMARY KEY,
  reference     TEXT UNIQUE NOT NULL,   -- human-friendly, e.g. MH-7K3Q9D
  access_token  TEXT NOT NULL,          -- lets the browser that placed the order view it
  customer_id   TEXT REFERENCES customers(id),
  customer_json TEXT NOT NULL,
  fulfilment    TEXT NOT NULL,          -- delivery | collection | none
  address_json  TEXT,
  lines_json    TEXT NOT NULL,          -- server-priced lines snapshot
  totals_json   TEXT NOT NULL,
  promo_code    TEXT,
  gift_wrap     INTEGER NOT NULL DEFAULT 0,
  lang          TEXT NOT NULL DEFAULT 'en',
  status        TEXT NOT NULL,          -- pending_payment | paid | payment_failed | cancelled
  payment_method   TEXT NOT NULL,       -- card | applepay | benefitpay
  payment_provider TEXT NOT NULL,       -- tap | test
  payment_id       TEXT,
  payment_status   TEXT,
  paid_at       TEXT,
  email_sent_at TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS bookings (
  id            TEXT PRIMARY KEY,
  order_id      TEXT NOT NULL REFERENCES orders(id),
  kind          TEXT NOT NULL,          -- workshop | table
  session_id    TEXT,
  project_id    TEXT,
  date          TEXT NOT NULL,
  time          TEXT NOT NULL,
  guests        INTEGER NOT NULL,
  customer_email TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'confirmed',  -- confirmed | cancelled
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS bookings_slot ON bookings(kind, date, time);

-- Test-mode payments only (never used when a real provider is configured).
CREATE TABLE IF NOT EXISTS test_payments (
  id            TEXT PRIMARY KEY,
  order_id      TEXT NOT NULL REFERENCES orders(id),
  amount_fils   INTEGER NOT NULL,
  method        TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'INITIATED',
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS enquiries (
  id            TEXT PRIMARY KEY,
  reference     TEXT UNIQUE NOT NULL,
  name          TEXT NOT NULL,
  email         TEXT NOT NULL,
  phone         TEXT NOT NULL,
  event_type    TEXT NOT NULL,
  package_id    TEXT,
  preferred_date TEXT NOT NULL,
  guests        INTEGER NOT NULL,
  location      TEXT NOT NULL,          -- studio | external
  location_details TEXT,
  requirements  TEXT,
  lang          TEXT NOT NULL DEFAULT 'en',
  status        TEXT NOT NULL DEFAULT 'new',
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS newsletter (
  email         TEXT PRIMARY KEY,
  lang          TEXT NOT NULL DEFAULT 'en',
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS reviews (
  id            TEXT PRIMARY KEY,
  product_id    TEXT NOT NULL,
  author        TEXT NOT NULL,
  rating        INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  body          TEXT NOT NULL,
  approved      INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
