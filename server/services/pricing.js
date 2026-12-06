// Server-side pricing. The browser never decides a price: every cart is re-priced here.
import { getProduct, priceProductLine } from './catalog.js';
import { getSession, getHold, slotStart } from './availability.js';
import { content, toFils } from './content.js';

const MAX_ITEMS = 40;

/**
 * @param {Array} items  cart items from the browser
 * @param {{promoCode?:string, giftWrap?:boolean, fulfilment?:'delivery'|'collection'}} opts
 */
export function quote(items, opts = {}) {
  const store = content.store();
  const lines = [];
  const issues = [];
  if (!Array.isArray(items)) items = [];
  for (const [index, item] of items.slice(0, MAX_ITEMS).entries()) {
    const key = item?.key || String(index);
    if (item?.type === 'product') {
      const p = getProduct(String(item.productId || ''));
      if (!p) { issues.push({ key, code: 'product_unavailable' }); continue; }
      let qty = Math.floor(Number(item.qty) || 1);
      qty = Math.min(Math.max(qty, 1), store.maxQtyPerLine);
      if (p.stock !== null && p.stock <= 0) { issues.push({ key, code: 'out_of_stock', productId: p.id }); continue; }
      if (p.stock !== null && qty > p.stock) { issues.push({ key, code: 'qty_reduced', available: p.stock }); qty = p.stock; }
      const { unitFils, options } = priceProductLine(p, item.options || {});
      lines.push({ key, type: 'product', productId: p.id, name: p.name, category: p.category, image: p.image, options, qty, unitFils, totalFils: unitFils * qty });
    } else if (item?.type === 'workshop' || item?.type === 'table') {
      const hold = item.holdId ? getHold(String(item.holdId)) : null;
      const guests = Math.floor(Number(item.guests) || 0);
      const holdOk = hold && hold.kind === item.type && hold.guests === guests && (hold.expires_at > Date.now());
      if (item.type === 'workshop') {
        const s = getSession(String(item.sessionId || ''));
        if (!s || !s.workshop) { issues.push({ key, code: 'session_unavailable' }); continue; }
        if (slotStart(s.date, s.time) <= Date.now()) { issues.push({ key, code: 'session_started' }); continue; }
        lines.push({ key, type: 'workshop', sessionId: s.id, workshopId: s.workshopId, name: s.workshop.name, image: s.workshop.image,
          date: s.date, time: s.time, durationMinutes: s.workshop.durationMinutes, guests, holdId: item.holdId,
          holdStatus: holdOk ? 'held' : 'expired', holdExpiresAt: hold?.expires_at || null,
          unitFils: s.priceFils, qty: guests, totalFils: s.priceFils * guests });
      } else {
        const project = content.tableProjects().find((p) => p.id === item.projectId);
        if (!project || !/^\d{4}-\d{2}-\d{2}$/.test(item.date || '') || !/^\d{2}:\d{2}$/.test(item.time || '')) { issues.push({ key, code: 'session_unavailable' }); continue; }
        const unit = toFils(project.price);
        lines.push({ key, type: 'table', projectId: project.id, name: project.name, image: project.image, date: item.date, time: item.time,
          durationMinutes: project.minutes, guests, holdId: item.holdId, holdStatus: holdOk ? 'held' : 'expired', holdExpiresAt: hold?.expires_at || null,
          unitFils: unit, qty: guests, totalFils: unit * guests });
      }
      if (guests < 1) issues.push({ key, code: 'invalid_guests' });
    } else {
      issues.push({ key, code: 'unknown_item' });
    }
  }

  const productsFils = lines.filter((l) => l.type === 'product').reduce((s, l) => s + l.totalFils, 0);
  const bookingsFils = lines.filter((l) => l.type !== 'product').reduce((s, l) => s + l.totalFils, 0);
  const hasProducts = productsFils > 0;

  // Promo code
  let discountFils = 0;
  let promo = null;
  const code = String(opts.promoCode || '').trim().toUpperCase();
  if (code) {
    const def = store.promoCodes[code];
    if (!def) issues.push({ key: 'promo', code: 'invalid_promo' });
    else {
      const base = def.appliesTo === 'products' ? productsFils : def.appliesTo === 'bookings' ? bookingsFils : productsFils + bookingsFils;
      if (base <= 0) issues.push({ key: 'promo', code: 'promo_not_applicable' });
      else {
        discountFils = def.type === 'percent' ? Math.round(base * def.value / 100) : Math.min(base, toFils(def.value));
        promo = { code, label: def.label };
      }
    }
  }

  const fulfilment = hasProducts ? (opts.fulfilment === 'collection' ? 'collection' : 'delivery') : 'none';
  const productsAfterDiscount = promo && store.promoCodes[code].appliesTo === 'products' ? productsFils - discountFils : productsFils;
  let deliveryFils = 0;
  if (fulfilment === 'delivery') deliveryFils = productsAfterDiscount >= toFils(store.delivery.freeOver) ? 0 : toFils(store.delivery.fee);
  const giftWrapFils = opts.giftWrap && hasProducts ? toFils(store.giftWrap.fee) : 0;

  const subtotalFils = productsFils + bookingsFils;
  let totalFils = subtotalFils - discountFils + deliveryFils + giftWrapFils;
  let vatFils;
  if (store.vat.pricesIncludeVat) {
    vatFils = Math.round(totalFils - totalFils / (1 + store.vat.rate));
  } else {
    vatFils = Math.round(totalFils * store.vat.rate);
    totalFils += vatFils;
  }

  return {
    currency: store.currency,
    lines,
    issues,
    promo,
    fulfilment,
    totals: {
      productsFils, bookingsFils, subtotalFils, discountFils, deliveryFils, giftWrapFils, vatFils, totalFils,
      vatIncluded: store.vat.pricesIncludeVat, vatLabel: store.vat.label,
      freeDeliveryOverFils: toFils(store.delivery.freeOver)
    }
  };
}
