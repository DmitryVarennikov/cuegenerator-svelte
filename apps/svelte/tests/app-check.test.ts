import { expect, test, type Page, type Request } from './fixtures';

// The e2e build is a production build, with the reCAPTCHA site key (.env.production): App Check starts on page load.
// The client fails open: a request must go out whether or not a token came.

const recaptchaScript = /^https:\/\/www\.google\.com\/recaptcha\/enterprise\.js/;
const exchange =
  /^https:\/\/content-firebaseappcheck\.googleapis\.com\/v1\/projects\/[^/]+\/apps\/[^/]+:exchangeRecaptchaEnterpriseToken/;
const fakeAppCheckToken = 'fake-app-check-token';
const fakeRecaptchaToken = 'fake-recaptcha-token';

let counterCalls: Request[];
let tokenCalls: Request[];

/** Stubs the API (never reach the real one from tests), recording its requests. */
async function stubApi(page: Page) {
  counterCalls = [];
  tokenCalls = [];
  await page.route('**/api', route => {
    tokenCalls.push(route.request());
    return route.fulfill({ json: { token: 'test-token' } });
  });
  await page.route('**/api/counter', route => {
    counterCalls.push(route.request());
    return route.fulfill({ json: { counter: route.request().method() === 'POST' ? 43 : 42 } });
  });
}

/**
 * Fakes reCAPTCHA Enterprise and the App Check exchange: the script defines the `grecaptcha.enterprise` the SDK
 * renders its invisible widget with and executes, and the exchange answers an App Check token for 1 hour.
 */
async function fakeAppCheck(page: Page) {
  const exchanges: Request[] = [];
  await page.route(recaptchaScript, route =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `(() => {
        let widget;
        window.grecaptcha = { enterprise: {
          ready: callback => callback(),
          render: (_container, params) => { widget = params; return 0; },
          execute: () => { widget.callback(${JSON.stringify(fakeRecaptchaToken)}); return Promise.resolve(${JSON.stringify(fakeRecaptchaToken)}); }
        } };
      })();`
    })
  );
  const cors = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': '*',
    'Access-Control-Allow-Methods': 'POST'
  };
  await page.route(exchange, route => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    exchanges.push(route.request());
    return route.fulfill({ headers: cors, json: { token: fakeAppCheckToken, ttl: '3600s' } });
  });
  return exchanges;
}

/** How many App Check tokens the SDK has stored in its IndexedDB (it writes the exchanged one there). */
function storedAppCheckTokens(page: Page) {
  return page.evaluate(
    () =>
      new Promise<number>(resolve => {
        const open = indexedDB.open('firebase-app-check-database');
        // never create the database: the SDK creates its store only when it creates the database itself
        open.onupgradeneeded = () => open.transaction?.abort();
        open.onerror = () => resolve(0);
        open.onsuccess = () => {
          const db = open.result;
          if (!db.objectStoreNames.contains('firebase-app-check-store')) {
            db.close();
            return resolve(0);
          }
          const count = db.transaction('firebase-app-check-store').objectStore('firebase-app-check-store').count();
          count.onsuccess = () => {
            db.close();
            resolve(count.result);
          };
          count.onerror = () => {
            db.close();
            resolve(0);
          };
        };
      })
  );
}

async function save(page: Page) {
  await page.getByLabel('Performer:').fill('Kreator');
  await page.getByLabel('Title:').fill('Outcast');
  await page.getByLabel('File name:').fill('outcast.mp3');
  await page.getByLabel('Tracklist:').fill('Forever\nPhobia');
  await page.getByLabel('Timings:').fill('00:00:00\n03:23:00');
  await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download .cue' }).click()]);
  await expect(page.getByTestId('cues-counter')).toMatchAriaSnapshot('- paragraph: 43 cues made');
}

test('the save carries the App Check token once App Check has answered', async ({ page }) => {
  await stubApi(page);
  const exchanges = await fakeAppCheck(page);

  await page.goto('/');
  await expect(page.getByTestId('cues-counter')).toMatchAriaSnapshot('- paragraph: 42 cues made');
  // The page-load counter read waits 500 ms at most for the first token (reCAPTCHA script, IndexedDB, exchange): on a
  // slow machine it goes without the header, so only check that it went out, and save once the SDK holds the token.
  await expect.poll(() => exchanges.length).toBe(1);
  // The exchange's request alone is not enough: if the read timed out, calls skip App Check until that attempt has
  // settled, and the SDK settles it only once the token is stored in IndexedDB. Seeing it there means it has.
  await expect.poll(() => storedAppCheckTokens(page)).toBe(1);
  await save(page);

  expect(counterCalls.map(call => call.method())).toEqual(['GET', 'POST']);
  expect(counterCalls[1].headers()['x-firebase-appcheck']).toBe(fakeAppCheckToken);
  // the token endpoint gets none
  expect(tokenCalls.map(call => call.headers()['x-firebase-appcheck'])).toEqual([undefined]);
  // one exchange, of the fake reCAPTCHA token: the save reused the SDK's token
  expect(exchanges).toHaveLength(1);
  expect(exchanges[0].postDataJSON()).toEqual({ recaptcha_enterprise_token: fakeRecaptchaToken });
});

test('the API calls go out without the App Check token when reCAPTCHA is blocked', async ({ page }) => {
  await stubApi(page);
  const recaptchaRequests: string[] = [];
  page.on('requestfailed', request => {
    if (recaptchaScript.test(request.url())) recaptchaRequests.push(request.url());
  });

  await page.goto('/');
  await expect(page.getByTestId('cues-counter')).toMatchAriaSnapshot('- paragraph: 42 cues made');
  await save(page);

  // App Check is on in this build: it tried to load reCAPTCHA, which the fixture blocked
  expect(recaptchaRequests).not.toHaveLength(0);
  expect(counterCalls.map(call => `${call.method()} ${call.headers()['x-firebase-appcheck']}`)).toEqual([
    'GET undefined',
    'POST undefined'
  ]);
  expect(counterCalls[1].postDataJSON()).toMatchObject({
    performer: 'Kreator',
    title: 'Outcast',
    saveSource: 'download'
  });
});
