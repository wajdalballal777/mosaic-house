// "Make a tile": a small interactive mosaic you build piece by piece.
// Click or drag to set tiles; mirror mode builds a symmetrical rosette automatically.
import { drawTile, rng } from '../core/mosaic.js?v=20261208b';
import { t } from '../core/i18n.js?v=20261208b';

const N = 12;
const COLORS = ['navy', 'turquoise', 'teal', 'saffron', 'gold', 'terracotta', 'pink', 'pearl'];

export function initMosaicMaker(root) {
  if (!root) return;
  const canvas = root.querySelector('canvas');
  const palette = root.querySelector('[data-palette]');
  const grid = Array.from({ length: N * N }, () => 'pearl');
  let color = 'turquoise';
  let mirror = true;
  let painting = false;
  let ctx; let size = 0; let cell = 0;
  const lightMap = Array.from({ length: N * N }, (_, i) => (rng(i + 11)() * 2 - 1));

  function resize() {
    size = Math.min(canvas.parentElement.getBoundingClientRect().width, 460);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = size * dpr; canvas.height = size * dpr;
    canvas.style.width = `${size}px`; canvas.style.height = `${size}px`;
    ctx = canvas.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    cell = size / N;
    draw();
  }
  function draw() {
    ctx.fillStyle = '#E4D9C4'; ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < grid.length; i++) drawCell(i);
  }
  function drawCell(i, pop = 0) {
    const x = i % N; const y = Math.floor(i / N);
    ctx.fillStyle = '#E4D9C4';
    ctx.fillRect(x * cell, y * cell, cell, cell);
    drawTile(ctx, x * cell + cell / 2, y * cell + cell / 2, cell - 3, grid[i], { light: lightMap[i], glow: pop });
  }
  function mirrors(x, y) {
    if (!mirror) return [[x, y]];
    const m = N - 1;
    return [[x, y], [m - x, y], [x, m - y], [m - x, m - y], [y, x], [m - y, x], [y, m - x], [m - y, m - x]];
  }
  function paintAt(e) {
    const r = canvas.getBoundingClientRect();
    const x = Math.floor(((e.clientX - r.left) / r.width) * N);
    const y = Math.floor(((e.clientY - r.top) / r.height) * N);
    if (x < 0 || y < 0 || x >= N || y >= N) return;
    for (const [mx, my] of mirrors(x, y)) {
      const i = my * N + mx;
      if (grid[i] === color) continue;
      grid[i] = color;
      drawCell(i, 0.8);
      setTimeout(() => drawCell(i), 160);
    }
  }
  canvas.addEventListener('pointerdown', (e) => { painting = true; canvas.setPointerCapture(e.pointerId); paintAt(e); });
  canvas.addEventListener('pointermove', (e) => { if (painting) paintAt(e); });
  canvas.addEventListener('pointerup', () => { painting = false; });
  canvas.addEventListener('pointercancel', () => { painting = false; });

  function renderPalette() {
    palette.innerHTML = COLORS.map((c) => `<button type="button" class="swatch-btn" data-color="${c}" aria-pressed="${c === color}" style="--sw:var(--${c === 'pearl' ? 'cream-light' : c === 'teal' ? 'turquoise' : c})" aria-label="${t(`maker.colors.${c}`)}"><span></span></button>`).join('');
  }
  palette.addEventListener('click', (e) => {
    const b = e.target.closest('[data-color]'); if (!b) return;
    color = b.dataset.color; renderPalette();
  });
  root.querySelector('[data-mirror]').addEventListener('change', (e) => { mirror = e.target.checked; });
  root.querySelector('[data-clear]').addEventListener('click', () => { grid.fill('pearl'); waveDraw(); });
  root.querySelector('[data-surprise]').addEventListener('click', () => { surprise(); waveDraw(); });
  root.querySelector('[data-save]').addEventListener('click', () => {
    const a = document.createElement('a');
    a.download = 'my-mosaic-house-tile.png';
    a.href = canvas.toDataURL('image/png');
    a.click();
  });

  // A random symmetrical rosette from three or four glass colours
  function surprise() {
    const rand = rng(Math.floor(Math.random() * 1e6));
    const picks = [...COLORS].sort(() => rand() - 0.5).slice(0, 4);
    const c = (N - 1) / 2;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const d = Math.max(Math.abs(x - c), Math.abs(y - c));             // square rings
      const diag = Math.abs(Math.abs(x - c) - Math.abs(y - c)) < 1;      // diagonals
      grid[y * N + x] = diag && d > 1.5 ? picks[3] : picks[Math.floor(d) % 3];
    }
  }
  function waveDraw() {
    const order = grid.map((_, i) => i).sort((a, b) => {
      const da = Math.hypot(a % N - N / 2, Math.floor(a / N) - N / 2);
      const db = Math.hypot(b % N - N / 2, Math.floor(b / N) - N / 2);
      return da - db;
    });
    order.forEach((i, k) => setTimeout(() => drawCell(i), Math.floor(k / 6) * 12));
  }

  renderPalette();
  surprise();
  new ResizeObserver(resize).observe(canvas.parentElement);
  document.addEventListener('langchange', renderPalette);
}
