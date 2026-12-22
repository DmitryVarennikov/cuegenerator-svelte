// One flat config for the whole monorepo. ESLint looks it up from each linted file's directory, so the workspaces'
// `lint` scripts (`eslint .`, run from apps/svelte or packages/core) find it here at the root; the root's own `lint`
// covers the files at the root (this config).
import { defineConfig } from 'eslint/config';
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import svelte from 'eslint-plugin-svelte';
import prettier from 'eslint-config-prettier';
import { importX } from 'eslint-plugin-import-x';
import { createTypeScriptImportResolver } from 'eslint-import-resolver-typescript';
import globals from 'globals';
import eslintComments from '@eslint-community/eslint-plugin-eslint-comments/configs';
import local from './eslint-local-rules.mjs';
import e2eFiles from './apps/svelte/e2e-files.json' with { type: 'json' };

const app = 'apps/svelte';
const core = 'packages/core';

// legacy syntax that runes mode still compiles: `createEventDispatcher` with no warning at all (callback props replace it)
const noEventDispatcher = {
  name: 'svelte',
  importNames: ['createEventDispatcher'],
  message: 'Deprecated in Svelte 5: take a callback prop instead.'
};
// one Firebase app: PR #14 removed a second initializeApp (in +layout.ts and AnalyticService). The SDK exports it from
// firebase/app and its own package @firebase/app; the compat SDK's default export carries it too, so that one goes whole.
const firebaseAppOwner = `${app}/src/firebase.ts`;
const firebaseAppMessage = `Import firebaseApp from ${firebaseAppOwner}: it is the only place that calls initializeApp.`;
const firebaseAppOnce = [
  { name: 'firebase/app', importNames: ['initializeApp'], message: firebaseAppMessage },
  { name: '@firebase/app', importNames: ['initializeApp'], message: firebaseAppMessage },
  { name: 'firebase/compat/app', message: firebaseAppMessage }
];
// the app's import bans, defined once: a block that sets no-restricted-imports replaces the rule's options, so the
// e2e block below spreads these into its own
const appImportBans = [noEventDispatcher, ...firebaseAppOnce];

// whatever reaches the browser console is public: PR #14 printed the Firebase config there. Through the global
// objects too (`window.console.log`), which no-console does not see.
const consoleMessage = 'Nothing in the app writes to the browser console (an exception goes on its line, see below).';
const consoleThroughGlobals = ['window', 'globalThis', 'self'].map(object => ({
  object,
  property: 'console',
  message: consoleMessage
}));

export default defineConfig([
  // a disable directive that no longer silences anything fails lint, so a stale exception can't linger
  { linterOptions: { reportUnusedDisableDirectives: 'error' } },
  {
    ignores: [
      // left over from the old build/turbo setup: an old checkout may still have them
      '**/.turbo/',
      `${core}/build/`,
      `${app}/.svelte-kit/`,
      `${app}/public/`,
      `${app}/test-results/`,
      `${app}/playwright-report/`,
      `${app}/coverage/`,
      `${core}/coverage/`
    ]
  },

  // the root's own config files (only this one so far): recommended and typescript-eslint recommended
  {
    files: ['*.{js,mjs,cjs,ts,mts,cts}'],
    extends: [js.configs.recommended, tseslint.configs.recommended],
    languageOptions: {
      globals: globals.node
    }
  },

  // apps/svelte: recommended, typescript-eslint recommended and svelte recommended
  {
    files: [`${app}/**/*.{js,mjs,cjs,ts,mts,cts,svelte}`],
    extends: [js.configs.recommended, tseslint.configs.recommended, svelte.configs.recommended],
    plugins: {
      local,
      '@eslint-community/eslint-comments': eslintComments.recommended.plugins['@eslint-community/eslint-comments']
    },
    languageOptions: {
      globals: { ...globals.browser, ...globals.node }
    },
    rules: {
      // the site has no base path, so a plain "/help" is already right; resolve() would prerender it as "./help"
      // (SvelteKit's relative paths), changing the markup the e2e tests check. goto() and the history calls stay checked.
      'svelte/no-navigation-without-resolve': ['error', { ignoreLinks: true }],
      // An exception goes on its line, and local/dated-exception checks it:
      // `// eslint-disable-next-line no-console -- <reason>; expires YYYY-MM-DD; approved-by: <GitHub user>`
      'no-console': 'error',
      'no-restricted-properties': ['error', ...consoleThroughGlobals],
      'local/dated-exception': ['error', { rules: ['no-console', 'no-restricted-properties'] }],
      // no directive may switch off every rule at once (`/* eslint-disable */`), and each one says why
      '@eslint-community/eslint-comments/no-unlimited-disable': 'error',
      '@eslint-community/eslint-comments/require-description': 'error',
      // only the disable/enable directives: an inline config comment (`/* eslint no-console: "off" -- why */`) would
      // switch a guarded rule off for the whole file with no exception to check
      '@eslint-community/eslint-comments/no-use': [
        'error',
        { allow: ['eslint-disable-next-line', 'eslint-disable-line', 'eslint-disable', 'eslint-enable'] }
      ],
      'no-restricted-imports': ['error', { paths: appImportBans }]
    }
  },
  {
    // e2e tests take `test` from tests/fixtures.ts, whose context blocks every third-party request (GA4, Firebase,
    // reCAPTCHA): a test importing @playwright/test directly would send real hits to production. The folder comes from
    // apps/svelte/e2e-files.json, which playwright.config.ts reads too, and the rule covers every file in it but the
    // fixture itself, whatever `testMatch` picks.
    files: [`${app}/${e2eFiles.testDir}/**/*.{js,mjs,cjs,jsx,ts,mts,cts,tsx}`],
    ignores: [`${app}/${e2eFiles.testDir}/fixtures.ts`],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            ...appImportBans,
            {
              name: '@playwright/test',
              message: "Import from './fixtures': its test blocks third-party requests."
            },
            {
              // the same test, re-exported by the playwright package
              name: 'playwright/test',
              message: "Import from './fixtures': its test blocks third-party requests."
            }
          ]
        }
      ]
    }
  },
  {
    // the owner of the Firebase app, and its test
    files: [firebaseAppOwner, `${app}/src/firebase.test.ts`],
    rules: { 'no-restricted-imports': ['error', { paths: [noEventDispatcher] }] }
  },
  {
    // components and rune modules (`*.svelte.ts`): svelte recommended sends both to svelte-eslint-parser, which needs
    // the TypeScript parser for their scripts
    files: [`${app}/**/*.svelte`, `${app}/**/*.svelte.{js,ts}`],
    languageOptions: {
      parserOptions: {
        parser: tseslint.parser,
        extraFileExtensions: ['.svelte'],
        // as vite.config.ts compiles every component of the app (there is no svelte.config.js to read it from)
        svelteFeatures: { runes: true }
      }
    },
    rules: {
      // every compiler warning is an error, so legacy syntax that runes mode only warns about (`on:click`,
      // `<slot />`) fails lint; eslint-plugin-svelte 3 no longer has this rule in recommended
      'svelte/valid-compile': 'error'
    }
  },

  // packages/core: recommended, import and the TypeScript adjustments of the core rules
  {
    files: [`${core}/**/*.{js,mjs,cjs,ts,mts,cts}`],
    extends: [
      js.configs.recommended,
      importX.flatConfigs.recommended,
      importX.flatConfigs.typescript,
      tseslint.configs.base,
      tseslint.configs.eslintRecommended
    ],
    languageOptions: {
      globals: globals.node
    },
    settings: {
      'import-x/resolver-next': [createTypeScriptImportResolver({ project: `${import.meta.dirname}/${core}` })]
    },
    rules: {
      // the base rule does not know TypeScript: it reports constructor parameter properties as unused
      'no-unused-vars': 'off',
      '@typescript-eslint/no-unused-vars': 'warn'
    }
  },

  // CommonJS: `.cjs` in both workspaces, and core's `.js` (.prettierrc.js), as core's package.json has
  // no "type". typescript-eslint would parse them as modules and reject their require() calls.
  {
    files: [`${app}/**/*.cjs`, `${core}/**/*.{js,cjs}`],
    languageOptions: { sourceType: 'commonjs' },
    rules: { '@typescript-eslint/no-require-imports': 'off' }
  },

  // last: off every rule that Prettier's formatting would fight (both packages run `prettier --check` in lint)
  prettier,
  svelte.configs.prettier
]);
