// Verifies that English and Arabic dictionaries contain exactly the same keys,
// and that every data-i18n key used in the HTML exists.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

const flat = (o, p = '') => Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' ? flat(v, `${p}${k}.`) : [`${p}${k}`]));
const en = new Set(flat(JSON.parse(readFileSync('public/assets/i18n/en.json', 'utf8'))));
const ar = new Set(flat(JSON.parse(readFileSync('public/assets/i18n/ar.json', 'utf8'))));
let problems = 0;
for (const k of en) if (!ar.has(k)) { console.log('Missing in ar.json:', k); problems++; }
for (const k of ar) if (!en.has(k)) { console.log('Missing in en.json:', k); problems++; }

const walk = (dir) => readdirSync(dir).flatMap((f) => { const p = path.join(dir, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
for (const file of walk('public').filter((f) => f.endsWith('.html'))) {
  const html = readFileSync(file, 'utf8');
  for (const m of html.matchAll(/data-i18n(?:-html)?="([^"]+)"/g)) if (!en.has(m[1])) { console.log(`${file}: unknown key ${m[1]}`); problems++; }
  for (const m of html.matchAll(/data-i18n-attr="([^"]+)"/g)) for (const pair of m[1].split(',')) { const k = pair.split(':')[1].trim(); if (!en.has(k)) { console.log(`${file}: unknown key ${k}`); problems++; } }
}
console.log(problems ? `${problems} problem(s) found.` : `OK — ${en.size} keys in English and Arabic.`);
process.exit(problems ? 1 : 0);
