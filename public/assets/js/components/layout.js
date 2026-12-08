// Shared behaviour for every page: language, header, mobile menu, cart badge, footer, reveals.
import { initI18n, setLang, getLang, t, L } from '../core/i18n.js?v=20261208b';
import { cart } from '../core/cart.js?v=20261208b';
import { api, getSite } from '../core/api.js?v=20261208b';
import { toast, hydrateMedia, setLoading, errorMessage } from '../core/ui.js?v=20261208b';
import { initTransitions, initScrollTiles } from './transitions.js?v=20261208b';
import { initInteractions } from './interactions.js?v=20261208b';

function markActiveNav() {
  const page = document.body.dataset.page;
  document.querySelectorAll('.main-nav a').forEach((a) => {
    if (a.dataset.nav === page) a.setAttribute('aria-current', 'page');
  });
}

function updateCartCount(bump = false) {
  const n = cart.count();
  document.querySelectorAll('[data-cart-count]').forEach((el) => {
    el.textContent = n;
    el.dataset.count = n;
    if (bump) { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }
  });
}

function setupMenu() {
  const btn = document.querySelector('[data-menu-toggle]');
  const nav = document.getElementById('mobile-nav');
  if (!btn || !nav) return;
  const close = () => { nav.hidden = true; btn.setAttribute('aria-expanded', 'false'); btn.querySelector('use').setAttribute('href', '#i-menu'); document.body.style.overflow = ''; };
  btn.addEventListener('click', () => {
    const open = nav.hidden;
    nav.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
    btn.querySelector('use').setAttribute('href', open ? '#i-close' : '#i-menu');
    document.body.style.overflow = open ? 'hidden' : '';
  });
  nav.addEventListener('click', (e) => { if (e.target.closest('a')) close(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !nav.hidden) close(); });
}

function setupLangToggle() {
  document.querySelectorAll('[data-lang-toggle]').forEach((b) => {
    const paint = () => { b.innerHTML = getLang() === 'ar' ? '<span lang="en">EN</span>' : '<span lang="ar">عربي</span>'; b.setAttribute('aria-label', t('nav.switchLang')); };
    paint();
    document.addEventListener('langchange', paint);
    b.addEventListener('click', () => setLang(getLang() === 'ar' ? 'en' : 'ar'));
  });
}

async function setupBusiness() {
  try {
    const { business } = await getSite();
    const paint = () => {
      document.querySelectorAll('[data-biz="address"]').forEach((el) => { el.textContent = L(business.address); });
      document.querySelectorAll('[data-biz="hours"]').forEach((el) => { el.textContent = L(business.hours); });
      document.querySelectorAll('[data-biz="phone"]').forEach((el) => { el.textContent = business.phone; });
      document.querySelectorAll('[data-biz-link]').forEach((el) => {
        const kind = el.dataset.bizLink;
        if (kind === 'whatsapp') el.href = `https://wa.me/${business.whatsapp.replace(/\D/g, '')}`;
        if (kind === 'phone') el.href = `tel:${business.phone.replace(/\s/g, '')}`;
        if (kind === 'instagram') el.href = business.instagram;
        if (kind === 'map' && business.mapUrl) el.href = business.mapUrl;
      });
    };
    paint();
    document.addEventListener('langchange', paint);
  } catch { /* footer keeps its static fallback text */ }
}

function setupNewsletter() {
  document.querySelectorAll('[data-newsletter]').forEach((form) => {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = form.querySelector('input[type=email]');
      const btn = form.querySelector('button');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(input.value.trim())) { toast(t('errors.invalid_email'), { type: 'error' }); input.focus(); return; }
      setLoading(btn, true);
      try {
        await api('/api/newsletter', { method: 'POST', body: { email: input.value.trim(), lang: getLang() } });
        form.reset();
        toast(t('footer.subscribed'));
      } catch (err) { toast(errorMessage(err), { type: 'error' }); }
      finally { setLoading(btn, false); }
    });
  });
}

function setupReveal() {
  const els = document.querySelectorAll('.reveal');
  if (!('IntersectionObserver' in window)) { els.forEach((e) => e.classList.add('is-in')); return; }
  const io = new IntersectionObserver((entries) => entries.forEach((en) => { if (en.isIntersecting) { en.target.classList.add('is-in'); io.unobserve(en.target); } }), { rootMargin: '0px 0px -8% 0px' });
  els.forEach((e) => io.observe(e));
}
export const observeReveal = setupReveal;

export async function initLayout() {
  initTransitions();
  await initI18n();
  hydrateMedia();
  initScrollTiles();
  initInteractions();
  document.querySelectorAll('[data-year]').forEach((el) => { el.textContent = new Date().getFullYear(); });
  markActiveNav();
  setupMenu();
  setupLangToggle();
  updateCartCount();
  document.addEventListener('cartchange', () => updateCartCount(true));
  document.addEventListener('langchange', () => hydrateMedia());
  setupBusiness();
  setupNewsletter();
  setupReveal();
  // Clear a field's error as soon as the customer corrects it
  const clearFieldError = (e) => {
    const f = e.target.closest?.('.field.has-error');
    if (!f) return;
    f.classList.remove('has-error');
    const msg = f.querySelector('.field__error'); if (msg) msg.textContent = '';
  };
  document.addEventListener('input', clearFieldError);
  document.addEventListener('change', clearFieldError);
}
