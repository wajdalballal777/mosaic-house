// Mosaic engine: draws realistic glass tiles on <canvas>. Every tile is a straight square
// (tiles only turn when they follow the curve of a medallion ring, like real opus work).

export const PALETTE = {
  navy: '#16233F', turquoise: '#1C8C89', saffron: '#E9A93A', terracotta: '#D4572F',
  pink: '#E7A0A6', gold: '#B8913A', teal: '#5FB8B0', sand: '#F2D9A0', pearl: '#FBF7EE', cream: '#F6F0E4'
};

// Small deterministic random generator so a design looks the same on every visit.
export function rng(seed = 1) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function hexToHsl(hex) {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16 & 255) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0; const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h /= 6;
  }
  return [h * 360, s * 100, l * 100];
}
const hsl = (h, s, l) => `hsl(${h.toFixed(1)} ${Math.max(0, Math.min(100, s)).toFixed(1)}% ${Math.max(0, Math.min(100, l)).toFixed(1)}%)`;

/**
 * Draw one glass tile centred at (cx, cy).
 * @param {number} light  -1..1 brightness variation (natural glass is never perfectly even)
 * @param {number} glow   0..1 extra brightness used for hover effects
 */
export function drawTile(ctx, cx, cy, size, color, { rot = 0, light = 0, glow = 0 } = {}) {
  const [h, s, l] = hexToHsl(PALETTE[color] || color);
  const L = l + light * 6 + glow * 18;
  const half = size / 2;
  ctx.save();
  ctx.translate(cx, cy);
  if (rot) ctx.rotate(rot);
  const g = ctx.createLinearGradient(-half, -half, half, half);
  g.addColorStop(0, hsl(h, s, L + 9));
  g.addColorStop(0.55, hsl(h, s, L));
  g.addColorStop(1, hsl(h, s + 4, L - 9));
  ctx.fillStyle = g;
  const r = size * 0.12;
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(-half, -half, size, size, r) : ctx.rect(-half, -half, size, size);
  ctx.fill();
  // glass highlight + soft lower edge
  ctx.fillStyle = `rgba(255,255,255,${0.22 + glow * 0.25})`;
  ctx.fillRect(-half + size * 0.12, -half + size * 0.1, size * 0.42, size * 0.12);
  ctx.fillStyle = 'rgba(0,0,0,0.10)';
  ctx.fillRect(-half + size * 0.08, half - size * 0.16, size * 0.84, size * 0.09);
  ctx.restore();
}

function setupCanvas(canvas, w, h) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

const pick = (rand, weights) => {
  const entries = Object.entries(weights);
  let t = rand() * entries.reduce((a, [, w]) => a + w, 0);
  for (const [k, w] of entries) { t -= w; if (t <= 0) return k; }
  return entries[0][0];
};

/**
 * Medallion: concentric rings of tiles with a 12-petal flower, like a classic mosaic rosette.
 */
export function drawMedallion(canvas, { size = 520, seed = 7, grout = '#EDE4D2' } = {}) {
  const ctx = setupCanvas(canvas, size, size);
  const rand = rng(seed);
  const R = size / 2 - 2;
  const tile = Math.max(6, size / 52);
  const step = tile * 1.16;
  ctx.fillStyle = grout;
  ctx.beginPath(); ctx.arc(size / 2, size / 2, R + 1, 0, Math.PI * 2); ctx.fill();
  const colorAt = (rn, a, ring) => {
    if (rn < 0.07) return 'terracotta';
    if (rn < 0.15) return 'saffron';
    if (rn < 0.2) return 'navy';
    if (rn < 0.6) {
      const tt = (rn - 0.2) / 0.4;                                   // 0 at the base of a petal, 1 at its tip
      const width = Math.sin(Math.PI * Math.min(1, tt * 1.08)) * 0.55; // lens-shaped petals
      const ang = Math.acos(Math.max(-1, Math.min(1, Math.cos(12 * a)))) / Math.PI; // 0 = petal centre line
      const petal = Math.round((a / (Math.PI * 2)) * 12) % 12;
      if (ang < width) {
        if (ang < 0.08 && tt > 0.12 && tt < 0.82) return 'saffron';  // vein
        return petal % 2 ? 'terracotta' : 'pink';
      }
      if (ang > 0.86 && tt > 0.5 && tt < 0.9) return 'gold';          // small jewel between petals
      return 'turquoise';
    }
    if (rn < 0.66) return 'gold';
    if (rn < 0.88) {
      const c = Math.cos(24 * a + Math.PI / 24);
      const mid = 1 - Math.abs(rn - 0.77) / 0.11;
      return c > 1 - mid * 1.1 ? 'saffron' : 'navy';
    }
    return ring % 2 ? 'turquoise' : 'teal';
  };
  let ring = 0;
  for (let r = step * 0.6; r < R - tile * 0.5; r += step, ring++) {
    const n = Math.max(6, Math.round((Math.PI * 2 * r) / step));
    const off = (ring % 2) * Math.PI / n;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + off;
      drawTile(ctx, size / 2 + Math.cos(a) * r, size / 2 + Math.sin(a) * r, tile, colorAt(r / R, a, ring), { rot: a, light: rand() * 2 - 1 });
    }
  }
}

/**
 * Interactive tile wall: straight square tiles; tiles near the pointer light up,
 * a click sends a ripple through the glass.
 */
export function tileWall(canvas, { tile = 22, gap = 3, colors = { saffron: 6, gold: 3, sand: 4 }, grout = '#F3E6C8', seed = 3, hole = null } = {}) {
  let tiles = [];
  let ctx; let W = 0; let H = 0;
  const lit = new Map();
  let ripple = null;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  function layout() {
    const rect = canvas.getBoundingClientRect();
    W = rect.width; H = rect.height;
    if (!W || !H) return;
    ctx = setupCanvas(canvas, W, H);
    const rand = rng(seed);
    tiles = [];
    const pitch = tile + gap;
    for (let y = gap / 2; y < H; y += pitch) {
      for (let x = gap / 2; x < W; x += pitch) {
        const cx = x + tile / 2; const cy = y + tile / 2;
        if (hole && Math.hypot(cx - W / 2, cy - H / 2) < hole(W, H)) continue;
        tiles.push({ cx, cy, color: pick(rand, colors), light: rand() * 2 - 1, glow: 0 });
      }
    }
    drawAll();
  }
  function drawAll() {
    ctx.fillStyle = grout; ctx.fillRect(0, 0, W, H);
    for (const t of tiles) drawTile(ctx, t.cx, t.cy, tile, t.color, t);
  }
  function redraw(t) {
    ctx.fillStyle = grout;
    ctx.fillRect(t.cx - tile / 2 - gap / 2, t.cy - tile / 2 - gap / 2, tile + gap, tile + gap);
    drawTile(ctx, t.cx, t.cy, tile, t.color, t);
  }
  let raf = 0; let pointer = null;
  function frame(now) {
    raf = 0;
    const changed = new Set(lit.keys());
    for (const t of lit.keys()) t.glow *= 0.86;
    if (pointer) {
      for (const t of tiles) {
        const d = Math.hypot(t.cx - pointer.x, t.cy - pointer.y);
        if (d < 90) { t.glow = Math.max(t.glow, 1 - d / 90); lit.set(t, 1); changed.add(t); }
      }
    }
    if (ripple) {
      const radius = (now - ripple.t0) * 0.9;
      for (const t of tiles) {
        const d = Math.abs(Math.hypot(t.cx - ripple.x, t.cy - ripple.y) - radius);
        if (d < 26) { t.glow = Math.max(t.glow, 0.9 * (1 - d / 26)); lit.set(t, 1); changed.add(t); }
      }
      if (radius > Math.hypot(W, H)) ripple = null;
    }
    for (const t of changed) { if (t.glow < 0.02) { t.glow = 0; lit.delete(t); } redraw(t); }
    if (lit.size || ripple) raf = requestAnimationFrame(frame);
  }
  const kick = () => { if (!raf && !reduce) raf = requestAnimationFrame(frame); };
  canvas.parentElement.addEventListener('pointermove', (e) => {
    const r = canvas.getBoundingClientRect(); pointer = { x: e.clientX - r.left, y: e.clientY - r.top }; kick();
  });
  canvas.parentElement.addEventListener('pointerleave', () => { pointer = null; kick(); });
  canvas.parentElement.addEventListener('click', (e) => {
    const r = canvas.getBoundingClientRect(); ripple = { x: e.clientX - r.left, y: e.clientY - r.top, t0: performance.now() }; kick();
  });
  new ResizeObserver(() => layout()).observe(canvas);
  layout();
}

/** Small static tile panel (used for section textures). */
export function tilePanel(canvas, { tile = 14, gap = 2, colors, grout = '#EDE4D2', seed = 1 } = {}) {
  const rect = canvas.getBoundingClientRect();
  const ctx = setupCanvas(canvas, rect.width, rect.height);
  const rand = rng(seed);
  ctx.fillStyle = grout; ctx.fillRect(0, 0, rect.width, rect.height);
  for (let y = gap / 2; y < rect.height; y += tile + gap)
    for (let x = gap / 2; x < rect.width; x += tile + gap)
      drawTile(ctx, x + tile / 2, y + tile / 2, tile, pick(rand, colors), { light: rand() * 2 - 1 });
}
