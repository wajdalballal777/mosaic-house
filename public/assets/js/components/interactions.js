// Shared interactions: 3D tilt, tile-by-tile image reveal, medallions, tile walls,
// mouse-trail tesserae in hero areas, and drag-to-turn pieces.
import { drawMedallion, tileWall } from '../core/mosaic.js?v=20261208b';

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;

// ---------------------------------------------------------------- 3D tilt
export function bindTilt(root = document) {
  if (reduce || !finePointer) return;
  root.addEventListener('pointermove', (e) => {
    const el = e.target.closest?.('[data-tilt]');
    if (!el) return;
    const r = el.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width - 0.5;
    const py = (e.clientY - r.top) / r.height - 0.5;
    const max = Number(el.dataset.tilt) || 7;
    el.style.transform = `perspective(900px) rotateX(${(-py * max).toFixed(2)}deg) rotateY(${(px * max).toFixed(2)}deg) translateZ(0)`;
    el.style.setProperty('--glare-x', `${(px + 0.5) * 100}%`);
    el.style.setProperty('--glare-y', `${(py + 0.5) * 100}%`);
    el.classList.add('is-tilting');
  });
  root.addEventListener('pointerout', (e) => {
    const el = e.target.closest?.('[data-tilt]');
    if (el && !el.contains(e.relatedTarget)) { el.style.transform = ''; el.classList.remove('is-tilting'); }
  });
}

// ---------------------------------------------------------------- soft image reveal
const revealIO = 'IntersectionObserver' in window && !reduce
  ? new IntersectionObserver((entries) => {
    for (const en of entries) {
      if (!en.isIntersecting) continue;
      revealIO.unobserve(en.target);
      en.target.classList.add('is-shown');
    }
  }, { rootMargin: '0px 0px -8% 0px' })
  : null;

function coverPh(ph) {
  if (!revealIO || ph.dataset.revealed) return;
  ph.dataset.revealed = '1';
  ph.classList.add('ph-soft');
  revealIO.observe(ph);
}

export function watchReveals() {
  document.querySelectorAll('.ph').forEach(coverPh);
  new MutationObserver((muts) => {
    for (const m of muts) for (const n of m.addedNodes) {
      if (n.nodeType !== 1) continue;
      if (n.classList?.contains('ph')) coverPh(n);
      n.querySelectorAll?.('.ph').forEach(coverPh);
    }
  }).observe(document.body, { childList: true, subtree: true });
}

// ---------------------------------------------------------------- medallions
export function initMedallions(root = document) {
  root.querySelectorAll('canvas[data-medallion]').forEach((c) => {
    if (c.dataset.ready) return;
    c.dataset.ready = '1';
    const size = Number(c.dataset.size) || c.getBoundingClientRect().width || 480;
    drawMedallion(c, { size, seed: Number(c.dataset.medallion) || 7, grout: c.dataset.grout || '#EDE4D2' });
    // Turns slowly as the page scrolls (the whole rosette turns, the tiles stay true to it)
    if (!reduce) {
      const spin = Number(c.dataset.spin || 0.06);
      const update = () => { c.style.transform = `rotate(${(window.scrollY * spin).toFixed(2)}deg)`; };
      window.addEventListener('scroll', () => requestAnimationFrame(update), { passive: true });
      update();
    }
  });
}

// ---------------------------------------------------------------- tile walls
export function initTileWalls(root = document) {
  root.querySelectorAll('canvas[data-tile-wall]').forEach((c) => {
    if (c.dataset.ready) return;
    c.dataset.ready = '1';
    const preset = {
      gold: { colors: { saffron: 6, gold: 3, sand: 4 }, grout: '#F3E6C8' },
      navy: { colors: { navy: 9, turquoise: 1, gold: 1 }, grout: '#0F1930' },
      pink: { colors: { pink: 6, pearl: 4, sand: 1 }, grout: '#F4E6E2' },
      turquoise: { colors: { turquoise: 6, teal: 3, navy: 1 }, grout: '#DCEAE6' }
    }[c.dataset.tileWall] || {};
    const holeR = Number(c.dataset.hole || 0);
    tileWall(c, { ...preset, tile: Number(c.dataset.tile) || 22, seed: Number(c.dataset.seed) || 3, hole: holeR ? (w, h) => Math.min(w, h) * holeR : null });
  });
}

// ---------------------------------------------------------------- tesserae trail (hero)
export function initTrail(root = document) {
  if (reduce || !finePointer) return;
  const tones = ['#1C8C89', '#E9A93A', '#D4572F', '#E7A0A6', '#B8913A'];
  root.querySelectorAll('[data-trail]').forEach((area) => {
    let last = 0; let i = 0;
    area.addEventListener('pointermove', (e) => {
      const now = performance.now();
      if (now - last < 45) return;
      last = now;
      const r = area.getBoundingClientRect();
      const t = document.createElement('i');
      t.className = 'trail-tile';
      t.style.left = `${Math.round((e.clientX - r.left) / 14) * 14}px`;  // snaps to a tile grid
      t.style.top = `${Math.round((e.clientY - r.top) / 14) * 14}px`;
      t.style.background = tones[i++ % tones.length];
      area.appendChild(t);
      setTimeout(() => t.remove(), 900);
    });
  });
}

// ---------------------------------------------------------------- drag to turn
export function bindTurn(el) {
  if (!el) return;
  const inner = el.querySelector('.turn__inner');
  let angle = 0; let start = null; let moved = false;
  const set = (a, animate) => { inner.style.transition = animate ? 'transform .6s cubic-bezier(.2,.7,.2,1)' : 'none'; inner.style.transform = `rotateY(${a}deg)`; };
  el.addEventListener('pointerdown', (e) => { start = { x: e.clientX, a: angle }; moved = false; el.setPointerCapture(e.pointerId); });
  el.addEventListener('pointermove', (e) => {
    if (!start) return;
    const dx = e.clientX - start.x;
    if (Math.abs(dx) > 4) moved = true;
    angle = start.a + dx * 0.6; set(angle, false);
  });
  const end = () => {
    if (!start) return;
    start = null;
    angle = Math.round(angle / 180) * 180; set(angle, true);
    el.classList.toggle('is-back', Math.abs(angle / 180) % 2 === 1);
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
  el.addEventListener('click', (e) => { if (moved) { e.stopPropagation(); e.preventDefault(); } }, true);
  el.querySelector('[data-turn-btn]')?.addEventListener('click', (e) => { e.stopPropagation(); angle += 180; set(angle, true); el.classList.toggle('is-back'); });
  el.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { angle += e.key === 'ArrowRight' ? 180 : -180; set(angle, true); el.classList.toggle('is-back'); } });
}

export function initInteractions() {
  bindTilt();
  watchReveals();
  initMedallions();
  initTileWalls();
  initTrail();
  initSliders();
}

/* Studio photo slider: arrow goes to the next photo (loops), swipe/scroll also works. */
function initSliders() {
  document.querySelectorAll('[data-slider]').forEach((root) => {
    const track = root.querySelector('[data-slider-track]');
    const slides = [...track.children];
    const dots = [...root.querySelectorAll('.studio-slider__dots i')];
    let current = 0;
    const mark = (i) => { current = i; dots.forEach((d, k) => d.classList.toggle('is-on', k === i)); };
    mark(0);
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => { if (e.isIntersecting && e.intersectionRatio > 0.6) mark(slides.indexOf(e.target)); });
    }, { root: track, threshold: [0.6] });
    slides.forEach((s) => io.observe(s));
    const go = (i) => {
      const s = slides[(i + slides.length) % slides.length];
      track.scrollTo({ left: s.offsetLeft - slides[0].offsetLeft, behavior: 'smooth' });
    };
    root.querySelector('[data-slider-next]').addEventListener('click', () => go(current + 1));
    track.addEventListener('keydown', (e) => {
      const fwd = document.documentElement.dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
      const back = document.documentElement.dir === 'rtl' ? 'ArrowRight' : 'ArrowLeft';
      if (e.key === fwd) { e.preventDefault(); go(current + 1); }
      if (e.key === back) { e.preventDefault(); go(current - 1); }
    });
  });
}
