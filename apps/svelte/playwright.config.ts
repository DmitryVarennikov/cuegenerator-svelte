import type { PlaywrightTestConfig } from '@playwright/test';

const config: PlaywrightTestConfig = {
  webServer: {
    // this build is the one deployed (apps/svelte/public, from pre-deploy in CI): show its output (warnings, chunk sizes)
    command: 'npm run build && npm run preview',
    port: 4173,
    stdout: 'pipe'
  },
  testDir: 'tests',
  testMatch: /(.+\.)?(test|spec)\.[jt]s/
};

export default config;
