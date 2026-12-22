import type { PlaywrightTestConfig } from '@playwright/test';
// the e2e files, also read by eslint.config.mjs: its ban on importing @playwright/test covers this whole folder
import e2eFiles from './e2e-files.json' with { type: 'json' };

const config: PlaywrightTestConfig = {
  webServer: {
    // this build is the one deployed (apps/svelte/public, from pre-deploy in CI): show its output (warnings, chunk sizes)
    command: 'npm run build && npm run preview',
    port: 4173,
    stdout: 'pipe'
  },
  // one locale on every machine: the counter's thousands separator follows it ("48,213 cues made")
  use: { locale: 'en-US' },
  testDir: e2eFiles.testDir,
  testMatch: e2eFiles.testMatch
};

export default config;
