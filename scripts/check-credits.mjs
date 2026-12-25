#!/usr/bin/env node
// Fails CI when an image file in the repository has no complete row in CREDITS.md.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const IMAGE = /\.(png|jpe?g|webp|gif|avif|svg|bmp)$/i;
const SKIP = new Set([
  'node_modules',
  'dist',
  '.git',
  '.wrangler',
  'test-results',
  'playwright-report',
  'coverage',
  'theme-private',
  '.superpowers',
  '.agents',
  '.claude',
]);

function walk(dir, root, out) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIP.has(entry.name)) walk(join(dir, entry.name), root, out);
    } else if (IMAGE.test(entry.name)) {
      out.push(relative(root, join(dir, entry.name)).split(sep).join('/'));
    }
  }
  return out;
}

/** Paths listed in CREDITS.md with a non-empty Author and License column. */
function creditedPaths(root) {
  const file = join(root, 'CREDITS.md');
  if (!existsSync(file)) return new Set();
  const rows = readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .filter((l) => l.trim().startsWith('|'))
    .map((l) => l.split('|').slice(1, -1).map((c) => c.trim()));
  const credited = new Set();
  for (const [path, author, , license] of rows) {
    if (!path || /^-+$/.test(path) || path === 'File') continue;
    if (!author || !license) continue;
    credited.add(path.replace(/^`|`$/g, ''));
  }
  return credited;
}

export function findUncredited(root) {
  const credited = creditedPaths(root);
  return walk(root, root, []).filter((p) => !credited.has(p)).sort();
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
  const missing = findUncredited(root);
  if (missing.length > 0) {
    console.error('These images need a row (File, Author, Source, License, Changes) in CREDITS.md:');
    for (const m of missing) console.error(`  - ${m}`);
    process.exit(1);
  }
  console.log('CREDITS.md covers every image in the repository.');
}
