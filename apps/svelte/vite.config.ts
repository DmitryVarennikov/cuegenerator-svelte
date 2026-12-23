import { execSync } from 'node:child_process';
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vitest/config';
import { resolveAppVersion } from './src/app-version.ts';

const appVersion = resolveAppVersion(process.env.GITHUB_SHA, () =>
  execSync('git rev-parse --short=7 HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString()
);

// The deployed "api" Cloud Function (2nd gen, us-central1). In production Firebase Hosting rewrites /api and /api/** to it
// (firebase.json); in `vite dev` this proxy does the same, so the app calls /api on its own origin everywhere.
const apiOrigin = 'https://us-central1-cuegenerator.cloudfunctions.net';
// /api, /api/... and /api?...: not /api-something. The path is forwarded unchanged; the function serves /api/counter.
const apiPath = '^/api(?:/|\\?|$)';

export default defineConfig({
  plugins: [
    sveltekit({
      preprocess: vitePreprocess(),
      compilerOptions: {
        // every component of the app in runes mode; libraries keep the mode they were written in
        runes: ({ filename }) => (filename.split(/[/\\]/).includes('node_modules') ? undefined : true)
      },
      // no fallback page: every route is prerendered
      adapter: adapter({ pages: 'public', assets: 'public', precompress: false })
    })
  ],
  server: {
    proxy: { [apiPath]: { target: apiOrigin, changeOrigin: true } }
  },
  preview: {
    // `vite preview` would inherit server.proxy: it serves only the Playwright tests, which must never reach the real
    // API (they stub /api with page.route), so the preview server proxies nothing
    proxy: {}
  },
  define: {
    __APP_VERSION__: JSON.stringify(appVersion)
  },
  test: {
    include: ['src/**/*.{test,spec}.{js,ts}'],
    coverage: {
      // `npm test` runs with coverage, so it fails below the floors; a partial run (a file, `-t`, watch) does not check
      // them. Only the TypeScript modules are measured: the .svelte components are covered by the Playwright tests.
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.{test,spec}.ts'],
      // the current coverage rounded down: v8 counts the same on every run, so any real drop fails. Raise them with it.
      thresholds: {
        statements: 98,
        branches: 97,
        functions: 98,
        lines: 99
      }
    }
  }
});
