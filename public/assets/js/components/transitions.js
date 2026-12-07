// Mosaic page transitions: glass tiles sweep in from where you clicked, the next page
// loads, then the tiles dissolve away. Also: a tile-strip scroll progress bar.
const KEY = 'mh.tt';
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const COLORS = ['#16233F', '#16233F', '#16233F', '#1B2A4B', '#16233F', '#1C8C89', '#B8913A', '#16233F', '#1C8C89', '#E9A93A', '#1B2A4B', '#B8913A'];
const TILE = 64;

function buildOverlay(seed) {
  const el = document.createElement('div');
  el.className = 'tt';
  el.setAttribute('aria-hidden', 'true');
  const cols = Math.ceil(window.innerWidth / TILE) + 1;
  const rows = Math.ceil(window.innerHeight / TILE) + 1;
  el.style.gridTemplateColumns = `repeat(${cols}, ${TILE}px)`;
  let s = seed;
  const rand = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const frag = document.createDocumentFragment();
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const t = document.createElement('i');
    t.style.backgroundColor = COLORS[Math.floor(rand() * COLORS.length)];
    t.dataset.c = c; t.dataset.r = r;
    frag.appendChild(t);
  }
  el.appendChild(frag);
  el.cols = cols; el.rows = rows;
  document.body.appendChild(el);
  return el;
}

function delays(el, ox, oy, spread) {
  const maxD = Math.hypot(Math.max(ox, window.innerWidth - ox), Math.max(oy, window.innerHeight - oy));
  for (const t of el.children) {
    const x = (+t.dataset.c + 0.5) * TILE; const y = (+t.dataset.r + 0.5) * TILE;
    const d = Math.hypot(x - ox, y - oy) / maxD;
    t.style.transitionDelay = `${Math.round(d * spread + Math.random() * 90)}ms`;
  }
}

function leave(href, ox, oy) {
  const seed = Math.floor(Math.random() * 10000);
  const el = buildOverlay(seed);
  delays(el, ox, oy, 360);
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('is-in')));
  try { sessionStorage.setItem(KEY, JSON.stringify({ seed, x: ox / window.innerWidth, y: oy / window.innerHeight })); } catch { /* ignore */ }
  setTimeout(() => { location.href = href; }, 560);
}

function arrive() {
  let data = null;
  try { data = JSON.parse(sessionStorage.getItem(KEY) || 'null'); sessionStorage.removeItem(KEY); } catch { /* ignore */ }
  const root = document.documentElement;
  if (!data || reduce) { root.classList.remove('tt-pending'); return; }
  const el = buildOverlay(data.seed);
  el.classList.add('is-in', 'no-anim');
  root.classList.remove('tt-pending');
  delays(el, window.innerWidth / 2, window.innerHeight / 2, 420);
  requestAnimationFrame(() => requestAnimationFrame(() => { el.classList.remove('no-anim', 'is-in'); el.classList.add('is-out'); }));
  setTimeout(() => el.remove(), 1100);
}

export function initTransitions() {
  arrive();
  window.addEventListener('pageshow', (e) => { if (e.persisted) document.querySelectorAll('.tt').forEach((x) => x.remove()); });
  if (reduce) return;
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest('a[href]');
    if (!a || a.target === '_blank' || a.hasAttribute('download') || a.dataset.noTransition !== undefined) return;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin) return;
    const samePage = url.pathname.replace(/\.html$/, '') === location.pathname.replace(/\.html$/, '');
    if (samePage) return; // in-page views (product details, booking tabs) keep their own behaviour
    e.preventDefault();
    leave(url.href, e.clientX || window.innerWidth / 2, e.clientY || window.innerHeight / 2);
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
