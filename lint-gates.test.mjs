// Proves each lint gate still fires: every probe is code a past change let through, linted in memory (lintText with a
// filePath, no file written) under the path it would have, and must give exactly the rule named next to it. A config
// change that narrows a `files` glob, drops a rule or stops parsing a file type fails here, naming the probe.
// Run by `npm run test:gates`, part of `npm run lint` (pre-deploy: CI and pre-push).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ESLint } from 'eslint';
import e2eFiles from './apps/svelte/e2e-files.json' with { type: 'json' };

const eslint = new ESLint({ cwd: import.meta.dirname });
// the same config with every directive comment ignored: a directive can switch off any rule, the guards of directives
// too (`/* eslint-disable local/dated-exception */`), so the guards run here once more where nothing can silence them
const eslintNoDirectives = new ESLint({ cwd: import.meta.dirname, allowInlineConfig: false });
const directiveGuards = new Set([
  'local/dated-exception',
  '@eslint-community/eslint-comments/no-unlimited-disable',
  '@eslint-community/eslint-comments/require-description',
  '@eslint-community/eslint-comments/no-use'
]);
const exception = 'r; expires 2099-01-01; approved-by: someone';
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
  ['apps/svelte/src/probe.ts', "window.console.log('x');\n", 'no-restricted-properties'],
  ['apps/svelte/src/probe.ts', "globalThis.console.warn('x');\n", 'no-restricted-properties'],
  // an exception to no-console goes on its line, with a reason, an expiry date and an approver
  ['apps/svelte/src/probe.ts', "// eslint-disable-next-line no-console\nconsole.log('x');\n", 'local/dated-exception'],
  [
    'apps/svelte/src/probe.ts',
    "// eslint-disable-next-line no-console -- r; expires 2020-01-01; approved-by: someone\nconsole.log('x');\n",
    'local/dated-exception'
  ],
  [
    'apps/svelte/src/probe.ts',
    "// eslint-disable-next-line no-console -- r; expires 2027-02-30; approved-by: someone\nconsole.log('x');\n",
    'local/dated-exception'
  ],
  [
    'apps/svelte/src/probe.ts',
    `/* eslint-disable no-console -- ${exception} */\nconsole.log('x');\n`,
    'local/dated-exception'
  ],
  [
    'apps/svelte/src/probe.ts',
    "/* eslint-disable */\nconsole.log('x');\n",
    '@eslint-community/eslint-comments/no-unlimited-disable'
  ],
  // an inline config comment switches the rule off for the whole file
  [
    'apps/svelte/src/probe.ts',
    '/* eslint no-console: "off" -- r */\nconsole.log(x);\n',
    '@eslint-community/eslint-comments/no-use'
  ],
  [
    'apps/svelte/src/probe.ts',
    "/* eslint no-console: 0 -- r */\nconsole.log('x');\n",
    '@eslint-community/eslint-comments/no-use'
  ],
  [
    'apps/svelte/src/routes/probe.svelte',
    '<script lang="ts">\n  /* eslint no-console: "off" -- r */\n  console.log(1);\n</script>\n',
    '@eslint-community/eslint-comments/no-use'
  ],
  // eslint-plugin-svelte applies no inline config from markup comments: the call still fails
  ['apps/svelte/src/routes/probe.svelte', '<!-- eslint no-console: off -->\n<p>{console.log(1)}</p>\n', 'no-console'],
  [
    'apps/svelte/src/routes/probe.svelte',
    '<!-- eslint-disable -->\n<p>{console.log(1)}</p>\n',
    'local/dated-exception'
  ],
  [
    'apps/svelte/src/routes/probe.svelte',
    '<!-- eslint-disable-next-line no-console -->\n<p>{console.log(1)}</p>\n',
    'local/dated-exception'
  ],
  // PR #14: +layout.ts and AnalyticService each called initializeApp
  [
    'apps/svelte/src/routes/+layout.ts',
    "import { initializeApp } from 'firebase/app';\ninitializeApp({});\n",
    'no-restricted-imports'
  ],
  [
    'apps/svelte/src/probe.ts',
    "import { initializeApp } from '@firebase/app';\ninitializeApp({});\n",
    'no-restricted-imports'
  ],
  [
    'apps/svelte/src/probe.ts',
    "import firebase from 'firebase/compat/app';\nfirebase.initializeApp({});\n",
    'no-restricted-imports'
  ],
  // the e2e block sets no-restricted-imports again: it must keep the app's bans
  [
    `${e2e}/probe.test.ts`,
    "import { initializeApp } from 'firebase/app';\ninitializeApp({});\n",
    'no-restricted-imports'
  ],
  [
    `${e2e}/probe.test.ts`,
    "import { createEventDispatcher } from 'svelte';\ncreateEventDispatcher();\n",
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

test('a dated, approved exception lets its line through', async () => {
  const code = `// eslint-disable-next-line no-console -- ${exception}\nconsole.log('x');\n`;
  const [result] = await eslint.lintText(code, { filePath: 'apps/svelte/src/probe.ts' });
  assert.deepEqual(result.messages, []);
});

test('an exception that silences nothing fails', async () => {
  const code = `// eslint-disable-next-line no-console -- ${exception}\nexport const x = 1;\n`;
  const [result] = await eslint.lintText(code, { filePath: 'apps/svelte/src/probe.ts' });
  assert.ok(
    result.messages.some(m => m.severity === 2 && m.message.startsWith('Unused eslint-disable directive')),
    JSON.stringify(result.messages)
  );
});

test('switching off the guard itself does not hide a bad exception', async () => {
  const code = "/* eslint-disable local/dated-exception, no-console -- x */\nconsole.log('x');\n";
  const [result] = await eslintNoDirectives.lintText(code, { filePath: 'apps/svelte/src/probe.ts' });
  assert.ok(
    result.messages.some(m => m.ruleId === 'local/dated-exception'),
    JSON.stringify(result.messages)
  );
});

test('switching off the inline-config guard does not let an inline config through', async () => {
  const code =
    '/* eslint-disable-next-line @eslint-community/eslint-comments/no-use -- x */\n/* eslint no-console: "off" -- r */\nconsole.log(1);\n';
  const [result] = await eslintNoDirectives.lintText(code, { filePath: 'apps/svelte/src/probe.ts' });
  assert.ok(
    result.messages.some(m => m.ruleId === '@eslint-community/eslint-comments/no-use'),
    JSON.stringify(result.messages)
  );
});

// the backstop of the probes above, on the app as it is
test('every directive comment in the app passes its guards, with no directive able to silence them', async () => {
  const results = await eslintNoDirectives.lintFiles(['apps/svelte']);
  assert.ok(results.length > 20, `only ${results.length} files linted`);
  const problems = results.flatMap(result =>
    result.messages
      .filter(m => directiveGuards.has(m.ruleId))
      .map(m => `${result.filePath}:${m.line} ${m.ruleId}: ${m.message}`)
  );
  assert.deepEqual(problems, []);
});
