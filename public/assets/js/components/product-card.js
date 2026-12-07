import { t, L } from '../core/i18n.js?v=20261208b';
import { money } from '../core/format.js?v=20261208b';
import { esc, icon, media } from '../core/ui.js?v=20261208b';
import { wishlist } from '../core/cart.js?v=20261208b';

const ACCENT = { large: 'gold', medium: 'terracotta', small: 'pink', kits: 'saffron', tiles: 'turquoise', tools: 'navy' };

export function productCard(p, { compact = false } = {}) {
  const href = `/shop?product=${encodeURIComponent(p.slug)}`;
  const wished = wishlist.has(p.id);
  const tags = [];
  if (!p.available) tags.push(`<span class="badge badge--navy">${esc(t('shop.soldOut'))}</span>`);
  else if (p.stock !== null && p.stock <= 2) tags.push(`<span class="badge badge--saffron">${esc(t('shop.onlyLeft', { n: p.stock }))}</span>`);
  if (p.category === 'kits') tags.push(`<span class="badge badge--turquoise">${esc(t('shop.kitTag'))}</span>`);
  return `
  <article class="product-card" data-product-id="${esc(p.id)}">
    <a class="product-card__media" data-tilt="8" href="${href}" tabindex="-1" aria-hidden="true">${media(p.image, { accent: ACCENT[p.category], label: t(`categories.${p.category}`) })}</a>
    <div class="product-card__tags">${tags.join('')}</div>
    <button class="product-card__wish" type="button" data-wish="${esc(p.id)}" aria-pressed="${wished}" aria-label="${esc(t('shop.addToWishlist'))}">${icon('heart')}</button>
    <div class="product-card__body">
      <span class="product-card__cat">${esc(t(`categories.${p.category}`))}</span>
      <h3 class="product-card__name"><a href="${href}">${esc(L(p.name))}</a></h3>
      ${compact ? '' : `<p class="product-card__desc">${esc(L(p.short))}</p>`}
      <div class="product-card__meta"><span class="price">${money(p.priceFils)}</span>${p.dimensions ? `<span class="product-card__size">${esc(p.dimensions)}</span>` : ''}</div>
      <div class="product-card__actions">
        <a class="btn btn--ghost btn--sm" href="${href}">${esc(t('shop.view'))}</a>
        <button class="btn btn--shop btn--sm" type="button" data-add="${esc(p.id)}" ${p.available ? '' : 'disabled'}>${esc(p.available ? t('shop.addToCart') : t('shop.soldOut'))}</button>
      </div>
    </div>
  </article>`;
}

/** Delegated handlers for add-to-cart and wishlist buttons inside a container. */
export function bindProductActions(container, { onAdd } = {}) {
  container.addEventListener('click', (e) => {
    const add = e.target.closest('[data-add]');
    if (add) { onAdd?.(add.dataset.add, add); return; }
    const wish = e.target.closest('[data-wish]');
    if (wish) {
      const on = wishlist.toggle(wish.dataset.wish);
      wish.setAttribute('aria-pressed', String(on));
    }
  });
}
