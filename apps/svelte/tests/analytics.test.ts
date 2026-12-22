import { expect, test, type BrowserContext, type Page } from './fixtures';
import { fileURLToPath } from 'node:url';
import { loadEnv } from 'vite';

/**
 * A golden master of the GA4 hits the site sends (event names and their params), as the analytics experiment reads
 * them. The unit tests mock the Firebase SDK, so only this test notices an SDK upgrade that changes what reaches GA.
 *
 * It needs the Firebase config the Playwright build is made with (`.env.production`). Nothing reaches Google but the
 * gtag.js script itself, which the SDK loads from googletagmanager.com and which makes the hits: the hits are
 * answered here with a 204, Firebase Installations and the SDK's config fetch are faked, the counter API is stubbed,
 * and the fixture (tests/fixtures.ts) aborts any other request off the site, reCAPTCHA and App Check included.
 */
const appDir = fileURLToPath(new URL('..', import.meta.url));
const firebase = loadEnv('production', appDir, 'VITE_APP_');

const gtagScript = /^https:\/\/www\.googletagmanager\.com\/gtag\/js\?/;
// www. and region1. (and any other) google-analytics.com host, and the older /collect path too
const collect = /^https:\/\/[a-z0-9.-]*google-analytics\.com\/(g\/)?collect/;
const installations = /^https:\/\/firebaseinstallations\.googleapis\.com\//;
const webConfig = /^https:\/\/firebase\.googleapis\.com\/v1alpha\/projects\/-\/apps\/[^/]+\/webConfig/;

type Hit = { url: string; body: string | null };

async function stubNetwork(context: BrowserContext, hits: Hit[]) {
  // Playwright tries the routes last registered first, so these win over the fixture's catch-all, which aborts the rest
  await context.route(gtagScript, route => route.continue());
  await context.route(collect, route => {
    hits.push({ url: route.request().url(), body: route.request().postData() });
    return route.fulfill({ status: 204 });
  });
  await context.route(installations, route => {
    const { fid } = route.request().postDataJSON() as { fid: string };
    return route.fulfill({
      json: {
        name: `projects/test/installations/${fid}`,
        fid,
        refreshToken: 'test-refresh-token',
        authToken: { token: 'test-auth-token', expiresIn: '604800s' }
      }
    });
  });
  await context.route(webConfig, route =>
    route.fulfill({
      json: {
        projectId: firebase.VITE_APP_PROJECT_ID,
        appId: firebase.VITE_APP_APP_ID,
        measurementId: firebase.VITE_APP_MEASUREMENT_ID
      }
    })
  );
  await context.route('**/api', route => route.fulfill({ json: { token: 'test-token' } }));
  await context.route('**/api/counter', route => route.fulfill({ json: { counter: 42 } }));
}

/**
 * The events in the hits, in order. A hit's URL carries the shared params (and, for a single event, its `en`); a
 * batch puts its events in the POST body, one per line, each with its own params.
 */
function events(hits: Hit[]) {
  return hits.flatMap(({ url, body }) => {
    const shared = new URL(url).searchParams;
    const lines = body ? body.split(/\r?\n/).filter(Boolean) : [''];
    return lines
      .map(line => new URLSearchParams([...shared, ...new URLSearchParams(line)]))
      .filter(params => params.has('en'));
  });
}

/** An event's name and its event params (`ep.*`), the fields the experiment reads. */
const summary = (params: URLSearchParams) => ({
  en: params.get('en'),
  ep: Object.fromEntries([...params].filter(([key]) => key.startsWith('ep.')))
});

const ourEvents = ['timing_warning_shown', 'cue_file_saved', 'prev_cue_loaded', 'cue_copied'];

async function makeCueWithTimingWarning(page: Page) {
  await page.getByLabel('Performer:').fill('Kreator');
  await page.getByLabel('Title:').fill('Outcast');
  await page.getByLabel('File name:').fill('outcast.aac');
  await page.getByLabel('File type:').selectOption('AAC');
  // a tracklist without timings: the warning shows once it has stayed for 1s (src/timing-warning.ts)
  await page.getByLabel('Tracklist:').fill('Forever\nPhobia');
  await expect(page.getByTestId('timing-warning')).toBeVisible();
  await page.getByLabel('Timings:').fill('00:00:00\n03:23:00');
  await expect(page.getByTestId('timing-warning')).toBeHidden();
}

test('sends GA4 the same events and params', async ({ page, context }) => {
  test.setTimeout(60_000);
  expect(firebase.VITE_APP_MEASUREMENT_ID, 'the Firebase config of .env.production').toBeTruthy();
  const hits: Hit[] = [];
  await stubNetwork(context, hits);

  await page.goto('/');
  await makeCueWithTimingWarning(page);
  await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download .cue' }).click()]);
  await page.getByRole('button', { name: 'Restore last cue' }).click();
  await expect(page.getByLabel('Title:')).toHaveValue('Outcast');
  // Copy is the other way to save: its own event (the same cue again, so it posts nothing)
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.getByRole('button', { name: 'Copy' }).click();
  await expect(page.getByTestId('copy-status')).toHaveText('Copied');

  // gtag batches the events and sends them some seconds later (on leaving the page it uses a beacon, which the
  // routes here may not see)
  await expect
    .poll(() => events(hits).filter(params => ourEvents.includes(params.get('en') ?? '')).length, { timeout: 30_000 })
    .toBe(ourEvents.length);
  const all = events(hits);

  // every hit goes to the site's GA4 property, in the GA4 protocol
  for (const params of all) {
    expect(params.get('v')).toBe('2');
    expect(params.get('tid')).toBe(firebase.VITE_APP_MEASUREMENT_ID);
  }
  expect(summary(all[0])).toEqual({ en: 'page_view', ep: { 'ep.origin': 'firebase' } });
  expect(all.filter(params => ourEvents.includes(params.get('en') ?? '')).map(summary)).toEqual([
    { en: 'timing_warning_shown', ep: { 'ep.origin': 'firebase', 'ep.warning_type': 'missing' } },
    { en: 'cue_file_saved', ep: { 'ep.origin': 'firebase' } },
    { en: 'prev_cue_loaded', ep: { 'ep.origin': 'firebase' } },
    { en: 'cue_copied', ep: { 'ep.origin': 'firebase' } }
  ]);
});
