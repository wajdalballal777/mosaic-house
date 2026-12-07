// Mosaic House web server: static pages + JSON API, using only Node.js built-ins.
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { config, ROOT, assertProductionConfig } from './lib/env.js';
import { getDb } from './lib/db.js';
import { HttpError, sendJson, securityHeaders } from './lib/http.js';
import { router } from './api/routes.js';
import { syncProducts } from './services/catalog.js';
import { ensureSessions } from './services/availability.js';

const PUBLIC = path.join(ROOT, 'public');
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml'
};
// Clean URLs for the five main pages (+ admin and test payment page)
const PAGES = { '/': 'index.html', '/about': 'about.html', '/shop': 'shop.html', '/bookings': 'bookings.html', '/services': 'bookings.html', '/cart': 'cart.html', '/checkout': 'cart.html', '/admin': 'admin.html' };

const security = securityHeaders(config.isProduction);

// Build id = hash of every front-end file. It replaces the "?v=…" markers in HTML/CSS/JS, so each
// deploy gets new URLs and browsers can cache files for a year without ever showing an old design.
function computeBuild(dir) {
  const h = createHash('sha1');
  const walk = (d) => { for (const f of readdirSync(d).sort()) { const p = path.join(d, f); const st = statSync(p); if (st.isDirectory()) walk(p); else h.update(p).update(readFileSync(p)); } };
  walk(dir);
  return h.digest('hex').slice(0, 10);
}
let BUILD = computeBuild(PUBLIC);
if (!config.isProduction) setInterval(() => { BUILD = computeBuild(PUBLIC); }, 2000).unref(); // pick up edits while developing
const stamp = (text) => text.replace(/v=20261208b/g, `v=${BUILD}`);
const partialCache = new Map();

async function partial(name) {
  const file = path.join(PUBLIC, 'partials', `${name}.html`);
  const s = await stat(file);
  const hit = partialCache.get(file);
  if (hit && hit.mtime === s.mtimeMs) return hit.html;
  const html = await readFile(file, 'utf8');
  partialCache.set(file, { mtime: s.mtimeMs, html });
  return html;
}

async function renderHtml(file) {
  let html = await readFile(file, 'utf8');
  for (let pass = 0; pass < 3; pass++) { // partials may include other partials
    const names = [...html.matchAll(/<!--\s*@include\s+([a-z-]+)\s*-->/g)].map((m) => m[1]);
    if (!names.length) break;
    for (const n of new Set(names)) html = html.replaceAll(new RegExp(`<!--\\s*@include\\s+${n}\\s*-->`, 'g'), await partial(n));
  }
  return html;
}

async function serveStatic(req, res, pathname) {
  let rel = PAGES[pathname] || pathname.replace(/^\/+/, '');
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.normalize(path.join(PUBLIC, rel));
  if (!file.startsWith(PUBLIC + path.sep) || rel.includes('partials/')) return false;
  let s;
  try { s = await stat(file); } catch { return false; }
  if (!s.isFile()) return false;
  const ext = path.extname(file).toLowerCase();
  const type = MIME[ext] || 'application/octet-stream';
  const headers = { 'Content-Type': type, ...security };
  if (ext === '.html') {
    headers['Cache-Control'] = 'no-cache';
    const body = stamp(await renderHtml(file));
    res.writeHead(200, headers);
    res.end(req.method === 'HEAD' ? undefined : body);
  } else {
    const versioned = new URL(req.url, 'http://x').searchParams.has('v');
    headers['Cache-Control'] = versioned ? 'public, max-age=31536000, immutable' : 'no-cache';
    const etag = `W/"${s.size.toString(36)}-${Math.floor(s.mtimeMs).toString(36)}-${BUILD}"`;
    headers.ETag = etag;
    if (!versioned && req.headers['if-none-match'] === etag) { res.writeHead(304, headers); res.end(); return true; }
    if (ext === '.js' || ext === '.css') {
      const body = stamp(await readFile(file, 'utf8'));
      res.writeHead(200, headers);
      res.end(req.method === 'HEAD' ? undefined : body);
      return true;
    }
    res.writeHead(200, headers);
    res.end(req.method === 'HEAD' ? undefined : await readFile(file));
  }
  return true;
}

async function handle(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const pathname = decodeURIComponent(url.pathname);
  try {
    if (pathname.startsWith('/api/')) {
      // Basic CSRF defence: state-changing API calls must come from our own origin.
      if (!['GET', 'HEAD'].includes(req.method) && !pathname.startsWith('/api/payments/webhook/')) {
        const origin = req.headers.origin;
        const host = req.headers['x-forwarded-host'] || req.headers.host;
        if (origin && new URL(origin).host !== host) throw new HttpError(403, 'forbidden_origin', 'Cross-site request blocked.');
      }
      const match = router.match(req.method, pathname);
      if (!match) throw new HttpError(404, 'not_found', 'Unknown API route');
      if (match.methodNotAllowed) throw new HttpError(405, 'method_not_allowed', 'Method not allowed');
      await match.handler(req, res, { params: match.params, url });
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'method_not_allowed', 'Method not allowed');
    if (await serveStatic(req, res, pathname)) return;
    const body = await renderHtml(path.join(PUBLIC, '404.html'));
    res.writeHead(404, { 'Content-Type': MIME['.html'], ...security });
    res.end(body);
  } catch (err) {
    if (res.headersSent) { res.end(); return; }
    if (err instanceof HttpError) {
      sendJson(res, err.status, { error: { code: err.code, message: err.message, ...(err.details ? { details: err.details } : {}) } }, security);
    } else {
      console.error('[server]', req.method, pathname, err);
      sendJson(res, 500, { error: { code: 'server_error', message: 'Something went wrong on our side. Please try again.' } }, security);
    }
  }
}

export function createServer() {
  getDb();
  syncProducts();
  ensureSessions(true);
  return http.createServer(handle);
}

const isMain = import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith(path.join('server', 'index.js'));
if (isMain) {
  const problems = assertProductionConfig();
  if (problems.length) {
    console.error('Configuration problems:\n - ' + problems.join('\n - '));
    process.exit(1);
  }
  createServer().listen(config.port, () => {
    console.log(`Mosaic House running at ${config.publicUrl}`);
    console.log(`Payments: ${config.payment.provider === 'test' ? 'TEST MODE (no real money — set TAP_SECRET_KEY for Tap Payments)' : 'Tap Payments'}`);
    if (!config.email.resendApiKey) console.log('Email: writing to data/outbox/ (set RESEND_API_KEY to send real email)');
    if (!config.adminToken) console.log('Admin: disabled (set ADMIN_TOKEN to enable /admin)');
  });
}
