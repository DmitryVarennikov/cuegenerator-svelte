// Every repo path CLAUDE.md names in backticks must exist: a rename or a deleted file otherwise leaves the doc pointing
// agents at nothing. Whether a word in a backticked span is a path is read from its shape, never from what is on disk
// now, so a renamed folder fails every path under it: a word with a slash that ends in a source or config file extension,
// or starts at one of the repo's top folders. URLs, hosts, site routes (`/api`), npm packages (`@firebase/app`,
// `firebase/app`), globs, placeholders and generated output are skipped. A path may be relative to the root,
// apps/svelte or packages/core, as the doc names app paths from either.
// Run by `npm run test:gates`, part of `npm run lint`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = import.meta.dirname;
const bases = ['.', 'apps/svelte', 'packages/core'];
const topFolders = new Set(['apps', 'packages', '.github']);
const fileExtension = /\.(?:[cm]?[jt]s|svelte|json|ya?ml|md|txt|html|css)$/;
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

/** The repo paths a markdown text names in backticks, by their shape. */
export function namedPaths(markdown) {
  const words = [...markdown.matchAll(/`([^`]+)`/g)].flatMap(m => m[1].split(/\s+/));
  return [
    ...new Set(
      words
        .map(word => word.replace(/^\(+/, '').replace(/[:.,)]+$/, ''))
        // not a URL, a site route ("/api"), a scoped package ("@firebase/app") or a relative URL ("./_app/")
        .filter(word => word.includes('/') && !word.includes('://') && !/^(?:\/|@|\.\.?\/)/.test(word))
        .filter(word => !/[*{}<>?$…"'=]/.test(word))
        // a host ("google.com/recaptcha/enterprise.js")
        .filter(word => !/^[\w-]+(?:\.[\w-]+)*\.(?:com|net|app|io|org|dev)\//.test(word))
        .filter(word => fileExtension.test(word) || topFolders.has(word.split('/')[0]))
        .filter(word => !word.split('/').some(segment => generated.has(segment)))
    )
  ];
}

/** The named paths that exist neither at the root, in apps/svelte nor in packages/core. */
export const missingPaths = markdown =>
  namedPaths(markdown).filter(path => !bases.some(base => existsSync(join(root, base, path))));

const paths = namedPaths(readFileSync(join(root, 'CLAUDE.md'), 'utf8'));

test('CLAUDE.md names repo paths', () => assert.ok(paths.length > 10, `only ${paths.length} paths found`));

for (const path of paths) {
  test(`CLAUDE.md: ${path} exists`, () => {
    assert.deepEqual(
      missingPaths(`\`${path}\``),
      [],
      `${path} is named in CLAUDE.md but exists neither at the root, in apps/svelte nor in packages/core`
    );
  });
}

// probes: a renamed folder must fail every path under it, and what is not a repo path must not count
test('a path under a folder that does not exist is missing', () => {
  assert.deepEqual(missingPaths('see `apps/svelte/e2e/x.test.ts`'), ['apps/svelte/e2e/x.test.ts']);
  assert.deepEqual(missingPaths('see `e2e/x.test.ts` and `apps/svelte/e2e`'), ['e2e/x.test.ts', 'apps/svelte/e2e']);
  assert.deepEqual(missingPaths('run `npx vitest run src/nope.test.ts -u`'), ['src/nope.test.ts']);
});
test('URLs, hosts, routes, packages, globs and generated output are not repo paths', () => {
  const words = [
    'https://example.com/a.js',
    'google.com/recaptcha/enterprise.js',
    '/api/counter',
    '/help.html',
    './_app/...',
    '@firebase/app',
    'firebase/app',
    'playwright/test',
    'svelte/valid-compile',
    'src/**/*.ts',
    'apps/svelte/.env.*',
    '$app/tsconfig',
    'apps/svelte/public',
    'packages/core/build',
    'href="/..."'
  ];
  assert.deepEqual(namedPaths(words.map(word => `\`${word}\``).join(' ')), []);
});
