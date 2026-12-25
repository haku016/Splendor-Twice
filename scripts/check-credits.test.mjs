import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { findUncredited } from './check-credits.mjs';

const HEADER = '| File | Author | Source | License | Changes |\n|---|---|---|---|---|\n';

function repo(files, credits) {
  const root = mkdtempSync(join(tmpdir(), 'credits-'));
  for (const [path, body] of Object.entries(files)) {
    mkdirSync(join(root, path, '..'), { recursive: true });
    writeFileSync(join(root, path), body);
  }
  writeFileSync(join(root, 'CREDITS.md'), credits);
  return root;
}

test('passes when every image has a credits row', () => {
  const root = repo({ 'apps/web/public/a.png': 'x' }, HEADER + '| `apps/web/public/a.png` | Me | Own photo | CC0 | none |\n');
  assert.deepEqual(findUncredited(root), []);
});

test('reports images without a row', () => {
  const root = repo({ 'apps/web/public/a.png': 'x', 'docs/b.webp': 'y' }, HEADER + '| apps/web/public/a.png | Me | Own | CC0 | none |\n');
  assert.deepEqual(findUncredited(root), ['docs/b.webp']);
});

test('ignores build output, dependencies and private theme folders', () => {
  const root = repo(
    { 'node_modules/x/a.png': 'x', 'apps/web/dist/a.jpg': 'x', 'theme-private/m.png': 'x', 'test-results/s.png': 'x' },
    HEADER,
  );
  assert.deepEqual(findUncredited(root), []);
});

test('rows with an empty author or license do not count', () => {
  const root = repo({ 'a.jpg': 'x' }, HEADER + '| a.jpg |  | somewhere |  | none |\n');
  assert.deepEqual(findUncredited(root), ['a.jpg']);
});
