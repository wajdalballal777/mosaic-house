// Loads the editable JSON content in /data. Files are re-read when they change on disk,
// so the studio can edit prices, workshops or packages without restarting the server.
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { ROOT } from '../lib/env.js';

const cache = new Map();

export function loadData(relPath) {
  const file = path.join(ROOT, 'data', relPath);
  const mtime = statSync(file).mtimeMs;
  const hit = cache.get(file);
  if (hit && hit.mtime === mtime) return hit.value;
  const value = JSON.parse(readFileSync(file, 'utf8'));
  cache.set(file, { mtime, value });
  return value;
}

export const toFils = (bd) => Math.round(Number(bd) * 1000);

export const content = {
  products: () => loadData('catalog/products.json').products,
  categories: () => loadData('catalog/categories.json').categories,
  workshops: () => loadData('bookings/workshops.json'),
  tableProjects: () => loadData('bookings/table-projects.json').projects,
  bookingConfig: () => loadData('bookings/booking-config.json'),
  events: () => loadData('bookings/events.json'),
  store: () => loadData('site/store-config.json'),
  business: () => loadData('site/business.json')
};
