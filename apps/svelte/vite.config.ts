import { execSync } from 'node:child_process';
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vitest/config';
import { resolveAppVersion } from './src/app-version.ts';

const appVersion = resolveAppVersion(process.env.GITHUB_SHA, () =>
  execSync('git rev-parse --short=7 HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString()
);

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
  define: {
    __APP_VERSION__: JSON.stringify(appVersion)
  },
  test: {
    include: ['src/**/*.{test,spec}.{js,ts}']
  }
});
