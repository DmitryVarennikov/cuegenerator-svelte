import { test as base } from '@playwright/test';

export { expect } from '@playwright/test';
export type { BrowserContext, Page, Request, Route } from '@playwright/test';

/**
 * Every e2e test imports `test` from here, never from @playwright/test: its browser context aborts each request to
 * another origin than the preview server's. The e2e build is a production build (`.env.production`), so without this
 * the tests would send real GA4 hits and Firebase Installations registrations, and load reCAPTCHA Enterprise and ask
 * App Check for tokens, polluting the production analytics. A test lets a third-party request through, or fakes it,
 * with its own `page.route`, which takes precedence over the context's route.
 */
export const test = base.extend({
  context: async ({ context, baseURL }, use) => {
    // the webServer's port gives the default baseURL (http://localhost:4173)
    const origin = new URL(baseURL ?? 'http://localhost:4173').origin;
    await context.route(
      url => url.origin !== origin,
      route => route.abort('blockedbyclient')
    );
    await use(context);
  }
});
