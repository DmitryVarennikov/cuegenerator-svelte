import { execSync } from 'node:child_process';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vitest/config';
import { resolveAppVersion } from './src/app-version';

const appVersion = resolveAppVersion(process.env.GITHUB_SHA, () =>
  execSync('git rev-parse --short=7 HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString()
);

export default defineConfig({
  plugins: [sveltekit()],
  define: {
    __APP_VERSION__: JSON.stringify(appVersion)
  },
  test: {
    include: ['src/**/*.{test,spec}.{js,ts}']
  }
});
