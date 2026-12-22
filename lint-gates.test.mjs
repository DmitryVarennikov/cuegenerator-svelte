// Proves each lint gate still fires: every probe is code a past change let through, linted in memory (lintText with a
// filePath, no file written) under the path it would have, and must give exactly the rule named next to it. A config
// change that narrows a `files` glob, drops a rule or stops parsing a file type fails here, naming the probe.
// Run by `npm run test:gates`, part of `npm run lint` (pre-deploy: CI and pre-push).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ESLint } from 'eslint';
import e2eFiles from './apps/svelte/e2e-files.json' with { type: 'json' };

const eslint = new ESLint({ cwd: import.meta.dirname });
const e2e = `apps/svelte/${e2eFiles.testDir}`;

// [file the probe pretends to be, its code, the rule that must report it as an error]
const probes = [
  // PR #21: the ban covered only tests/**/*.test.ts, while Playwright also ran *.spec.*, .js and more
  [`${e2e}/probe.spec.js`, "import { test } from '@playwright/test';\ntest('x', () => {});\n", 'no-restricted-imports'],
  [`${e2e}/probe.test.ts`, "import { test } from 'playwright/test';\ntest('x', () => {});\n", 'no-restricted-imports'],
  // PR #17: .mjs and .cjs were linted with zero rules, .mts and .cts not at all
  ['apps/svelte/src/probe.mjs', 'const unused = 1;\n', '@typescript-eslint/no-unused-vars'],
  ['apps/svelte/src/probe.cjs', 'undefinedThing();\n', 'no-undef'],
  ['apps/svelte/src/probe.mts', 'const unused = 1;\n', '@typescript-eslint/no-unused-vars'],
  ['packages/core/probe.cjs', 'undefinedThing();\n', 'no-undef'],
  ['packages/core/src/probe.mts', 'debugger;\n', 'no-debugger'],
  // PR #17: nothing linted the root's own config files
  ['probe.mjs', 'const unused = 1;\n', '@typescript-eslint/no-unused-vars'],
  // PR #14: the Firebase config was printed to the browser console
  ['apps/svelte/src/probe.ts', "console.info('Firebase', {});\n", 'no-console'],
  ['apps/svelte/src/routes/probe.svelte', '<script lang="ts">\n  console.log(\'x\');\n</script>\n', 'no-console'],
  // PR #14: +layout.ts and AnalyticService each called initializeApp
  [
    'apps/svelte/src/routes/+layout.ts',
    "import { initializeApp } from 'firebase/app';\ninitializeApp({});\n",
    'no-restricted-imports'
  ],
  // PR #16: legacy Svelte syntax that runes mode only warns about, or compiles silently
  ['apps/svelte/src/routes/probe.svelte', '<div><slot /></div>\n', 'svelte/valid-compile'],
  ['apps/svelte/src/routes/probe.svelte', '<button on:click={() => {}}>x</button>\n', 'svelte/valid-compile'],
  [
    'apps/svelte/src/routes/probe.svelte',
    '<script lang="ts">\n  import { createEventDispatcher } from \'svelte\';\n  createEventDispatcher();\n</script>\n',
    'no-restricted-imports'
  ]
];

for (const [filePath, code, ruleId] of probes) {
  test(`${filePath} fails ${ruleId}: ${code
    .split('\n')
    .find(line => !line.startsWith('<script'))
    .trim()}`, async () => {
    const [result] = await eslint.lintText(code, { filePath, warnIgnored: true });
    const errors = result.messages.filter(m => m.severity === 2);
    assert.ok(
      errors.some(m => m.ruleId === ruleId),
      `expected ${ruleId}, got: ${JSON.stringify(errors.map(m => m.ruleId ?? m.message))}`
    );
  });
}

// PR #17: rune modules (*.svelte.ts) went to svelte-eslint-parser without the TypeScript parser, so valid Svelte 5
// failed lint with a parsing error
test('a rune module with type annotations parses', async () => {
  const code = 'export function counter(start: number) {\n  let n = $state<number>(start);\n  return () => n++;\n}\n';
  const [result] = await eslint.lintText(code, { filePath: 'apps/svelte/src/probe.svelte.ts' });
  assert.deepEqual(
    result.messages.filter(m => m.fatal),
    []
  );
});
