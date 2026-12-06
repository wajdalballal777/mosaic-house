// Product catalogue: JSON file is the editable source; the database tracks live stock.
import { all, get, run, getDb } from '../lib/db.js';
import { content, toFils } from './content.js';

let lastSynced = null;

export function syncProducts() {
  const products = content.products();
  if (lastSynced === products) return;
  const db = getDb();
  const upsert = db.prepare(`
    INSERT INTO products (id, slug, category, price_fils, stock, active, data_json)
    VALUES (?, ?, ?, ?, ?, 1, ?)
    ON CONFLICT(id) DO UPDATE SET slug = excluded.slug, category = excluded.category,
      price_fils = excluded.price_fils, data_json = excluded.data_json, active = 1, updated_at = datetime('now')`);
  db.exec('BEGIN');
  try {
    const ids = [];
    for (const p of products) {
      ids.push(p.id);
      upsert.run(p.id, p.slug, p.category, toFils(p.price), p.stock ?? null, JSON.stringify(p));
    }
    if (ids.length) db.prepare(`UPDATE products SET active = 0 WHERE id NOT IN (${ids.map(() => '?').join(',')})`).run(...ids);
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
  lastSynced = products;
}

function hydrate(row) {
  const p = JSON.parse(row.data_json);
  return { ...p, priceFils: row.price_fils, stock: row.stock, available: row.stock === null || row.stock > 0 };
}

export function listProducts() {
  syncProducts();
  const order = new Map(content.products().map((p, i) => [p.id, i]));
  return all('SELECT * FROM products WHERE active = 1').map(hydrate).sort((a, b) => order.get(a.id) - order.get(b.id));
}

export function getProduct(idOrSlug) {
  syncProducts();
  const row = get('SELECT * FROM products WHERE active = 1 AND (id = ? OR slug = ?)', idOrSlug, idOrSlug);
  return row ? hydrate(row) : null;
}

export function productReviews(productId) {
  return all('SELECT id, author, rating, body, created_at FROM reviews WHERE product_id = ? AND approved = 1 ORDER BY created_at DESC LIMIT 20', productId);
}

export function addReview({ productId, author, rating, body }, newId) {
  run('INSERT INTO reviews (id, product_id, author, rating, body, approved) VALUES (?, ?, ?, ?, ?, 0)', newId, productId, author, rating, body);
}

/** Resolve chosen options and the unit price (fils) for a product line. */
export function priceProductLine(product, chosen = {}) {
  let unit = product.priceFils;
  const resolved = {};
  for (const opt of product.options || []) {
    const pick = opt.values.find((v) => v.id === chosen[opt.key]) || opt.values[0];
    resolved[opt.key] = { id: pick.id, label: pick.label };
    unit += toFils(pick.priceDelta || 0);
  }
  return { unitFils: unit, options: resolved };
}
