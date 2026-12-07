// Gentle page transitions: the page softly fades into a pale veil of cream glass tiles,
// the next page loads, and the veil melts away. No flashing, no movement of tiles.
const KEY = 'mh.tt';
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

function veil() {
  let el = document.querySelector('.tt-veil');
  if (!el) {
    el = document.createElement('div');
    el.className = 'tt-veil';
    el.setAttribute('aria-hidden', 'true');
    document.body.appendChild(el);
  }
  return el;
}

function leave(href) {
  const el = veil();
  try { sessionStorage.setItem(KEY, '1'); } catch { /* ignore */ }
  requestAnimationFrame(() => el.classList.add('is-on'));
  setTimeout(() => { location.href = href; }, 150);
}

function arrive() {
  let came = false;
  try { came = !!sessionStorage.getItem(KEY); sessionStorage.removeItem(KEY); } catch { /* ignore */ }
  const root = document.documentElement;
  if (!came || reduce) { root.classList.remove('tt-pending'); return; }
  const el = veil();
  el.classList.add('is-on', 'no-anim');
  root.classList.remove('tt-pending');
  requestAnimationFrame(() => requestAnimationFrame(() => { el.classList.remove('no-anim', 'is-on'); }));
  setTimeout(() => el.remove(), 450);
}

export function initTransitions() {
  arrive();
  window.addEventListener('pageshow', (e) => { if (e.persisted) document.querySelectorAll('.tt-veil').forEach((x) => x.remove()); });
  if (reduce) return;
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest('a[href]');
    if (!a || a.target === '_blank' || a.hasAttribute('download') || a.dataset.noTransition !== undefined) return;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin) return;
    const samePage = url.pathname.replace(/\.html$/, '') === location.pathname.replace(/\.html$/, '');
    if (samePage) return; // in-page views (product details, service tabs) keep their own behaviour
    e.preventDefault();
    leave(url.href);
  });
}

// A strip of tiles under the header that fills as you scroll
export function initScrollTiles() {
  const header = document.getElementById('site-header');
  if (!header) return;
  const bar = document.createElement('div');
  bar.className = 'scroll-tiles';
  bar.setAttribute('aria-hidden', 'true');
  const N = 40;
  const tones = ['turquoise', 'saffron', 'terracotta', 'gold', 'navy'];
  for (let i = 0; i < N; i++) { const s = document.createElement('i'); s.dataset.tone = tones[i % tones.length]; bar.appendChild(s); }
  header.appendChild(bar);
  let ticking = false;
  const update = () => {
    ticking = false;
    const max = document.documentElement.scrollHeight - window.innerHeight;
    const lit = max > 0 ? Math.round((window.scrollY / max) * N) : 0;
    [...bar.children].forEach((t, i) => t.classList.toggle('on', i < lit));
  };
  window.addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
  update();
}
