// Every repo path CLAUDE.md names in backticks must exist: a rename or a deleted file otherwise leaves the doc pointing
// agents at nothing. A path is a backticked span with a slash whose first segment is a folder or file at the root, in
// apps/svelte or in packages/core (as the doc names app paths from either); globs and build output are skipped.
// Run by `npm run test:gates`, part of `npm run lint`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const root = import.meta.dirname;
const bases = ['.', 'apps/svelte', 'packages/core'];
const generated = new Set([
  '.git',
  'node_modules',
  'public',
  '.svelte-kit',
  'coverage',
  'build',
  '.turbo',
  'test-results'
]);
const firstSegments = new Set(
  bases.flatMap(base => readdirSync(join(root, base))).filter(name => !generated.has(name))
);

const spans = [...readFileSync(join(root, 'CLAUDE.md'), 'utf8').matchAll(/`([^`\s]+)`/g)].map(m => m[1]);
const paths = spans
  .map(span => span.replace(/[:.,]+$/, ''))
  .filter(span => span.includes('/') && !/[*{}<>?$…]/.test(span))
  .filter(span => firstSegments.has(span.split('/')[0]))
  .filter(span => !span.split('/').some(segment => generated.has(segment)));

test('CLAUDE.md names repo paths', () => assert.ok(paths.length > 10, `only ${paths.length} paths found`));

for (const path of new Set(paths)) {
  test(`CLAUDE.md: ${path} exists`, () => {
    assert.ok(
      bases.some(base => existsSync(join(root, base, path))),
      `${path} is named in CLAUDE.md but exists neither at the root, in apps/svelte nor in packages/core`
    );
  });
}
