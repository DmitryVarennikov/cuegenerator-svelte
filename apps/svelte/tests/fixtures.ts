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
    // Teardown: nothing may leave the browser between the end of the test and the close of the context. Offline, a
    // request the page still sends then (gtag's batch timer, say) fails even when a test's own route lets it through
    // (tests/analytics.test.ts lets gtag.js through, for one). A test that checks requests collects them before it ends
    // (analytics.test.ts waits for gtag's batch). Checked in Chromium (Playwright 1.66): a beacon or keepalive fetch
    // sent while a page closes or navigates away skips the routes, and on a close offline too (the browser sends it
    // once the page is gone); but the context's close, which ends every test, gives the page no `pagehide` or
    // `visibilitychange`, so gtag sends nothing then. So a test that lets gtag.js load must not close or leave its page
    // (page.close(), reload, another goto): gtag's flush on `pagehide` would reach Google.
    await context.setOffline(true);
  }
});
