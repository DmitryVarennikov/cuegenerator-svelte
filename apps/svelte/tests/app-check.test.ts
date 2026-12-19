import { expect, test, type Page, type Request } from './fixtures';

// The e2e build is a production build, with the reCAPTCHA site key (.env.production): App Check starts on page load.
// The server only monitors App Check, so a request must go out whether or not a token came.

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

async function save(page: Page) {
  await page.getByLabel('Performer:').fill('Kreator');
  await page.getByLabel('Title:').fill('Outcast');
  await page.getByLabel('File name:').fill('outcast.mp3');
  await page.getByLabel('Tracklist:').fill('Forever\nPhobia');
  await page.getByLabel('Timings:').fill('00:00:00\n03:23:00');
  await Promise.all([
    page.waitForEvent('download'),
    page.locator('input[type=button]', { hasText: 'Save Cue to file' }).click()
  ]);
  await expect(page.getByTitle('cues-counter')).toHaveText('43');
}

test('the API calls carry the App Check token when App Check answers', async ({ page }) => {
  await stubApi(page);
  const exchanges = await fakeAppCheck(page);

  await page.goto('/');
  await expect(page.getByTitle('cues-counter')).toHaveText('42');
  await save(page);

  expect(counterCalls.map(call => `${call.method()} ${call.headers()['x-firebase-appcheck']}`)).toEqual([
    `GET ${fakeAppCheckToken}`,
    `POST ${fakeAppCheckToken}`
  ]);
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
  await expect(page.getByTitle('cues-counter')).toHaveText('42');
  await save(page);

  // App Check is on in this build: it tried to load reCAPTCHA, which the fixture blocked
  expect(recaptchaRequests).not.toHaveLength(0);
  expect(counterCalls.map(call => `${call.method()} ${call.headers()['x-firebase-appcheck']}`)).toEqual([
    'GET undefined',
    'POST undefined'
  ]);
  expect(counterCalls[1].postDataJSON()).toMatchObject({ performer: 'Kreator', title: 'Outcast' });
});
