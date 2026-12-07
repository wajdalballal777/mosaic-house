// One cart for products, DIY kits, workshop seats and studio tables (stored in localStorage).
// Prices shown in the browser are always re-calculated by the server (/api/cart/quote).
import { api } from './api.js?v=20261208b';

const KEY = 'mh.cart.v1';
const empty = () => ({ items: [], promoCode: '', giftWrap: false, fulfilment: 'delivery' });

function read() {
  try { return { ...empty(), ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return empty(); }
}
function write(state) {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* storage full or blocked */ }
  document.dispatchEvent(new CustomEvent('cartchange', { detail: state }));
}
const key = () => Math.random().toString(36).slice(2, 10);

export const cart = {
  get: read,
  count() {
    return read().items.reduce((n, i) => n + (i.type === 'product' ? i.qty : 1), 0);
  },
  addProduct(productId, qty = 1, options = {}) {
    const s = read();
    const existing = s.items.find((i) => i.type === 'product' && i.productId === productId && JSON.stringify(i.options || {}) === JSON.stringify(options));
    if (existing) existing.qty = Math.min(existing.qty + qty, 20);
    else s.items.push({ key: key(), type: 'product', productId, qty, options });
    write(s);
  },
  /** booking = { type: 'workshop'|'table', holdId, guests, sessionId? , projectId?, date?, time? } */
  addBooking(booking, replaceKey) {
    const s = read();
    const idx = replaceKey ? s.items.findIndex((i) => i.key === replaceKey) : -1;
    const item = { key: replaceKey || key(), ...booking };
    if (idx >= 0) s.items[idx] = item; else s.items.push(item);
    write(s);
    return item.key;
  },
  setQty(itemKey, qty) {
    const s = read();
    const it = s.items.find((i) => i.key === itemKey);
    if (it) it.qty = Math.max(1, Math.min(20, qty));
    write(s);
  },
  remove(itemKey) {
    const s = read();
    const it = s.items.find((i) => i.key === itemKey);
    if (it?.holdId) api(`/api/holds/${encodeURIComponent(it.holdId)}`, { method: 'DELETE' }).catch(() => {});
    s.items = s.items.filter((i) => i.key !== itemKey);
    write(s);
  },
  find: (itemKey) => read().items.find((i) => i.key === itemKey),
  setOptions(patch) { write({ ...read(), ...patch }); },
  clear() { write(empty()); },
  quote(extra = {}) {
    const s = read();
    return api('/api/cart/quote', { method: 'POST', body: { items: s.items, promoCode: s.promoCode, giftWrap: s.giftWrap, fulfilment: s.fulfilment, ...extra } });
  }
};

// Keep tabs in sync
window.addEventListener('storage', (e) => { if (e.key === KEY) document.dispatchEvent(new CustomEvent('cartchange', { detail: read() })); });

// Wishlist (local only)
const WKEY = 'mh.wishlist.v1';
export const wishlist = {
  all() { try { return JSON.parse(localStorage.getItem(WKEY) || '[]'); } catch { return []; } },
  has(id) { return this.all().includes(id); },
  toggle(id) {
    const list = this.all();
    const next = list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
    try { localStorage.setItem(WKEY, JSON.stringify(next)); } catch { /* ignore */ }
    return next.includes(id);
  }
};
