import { expect, test, type Page, type Request } from '@playwright/test';

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const appVersionPattern = /^[A-Za-z0-9._-]{1,64}$/;

/** Stubs the counter API (never bump the public counter from tests) and blocks analytics; returns the POSTs seen. */
async function stubNetwork(page: Page): Promise<Request[]> {
  const posts: Request[] = [];
  await page.route(/google-analytics\.com|googletagmanager\.com|firebase(installations)?\.googleapis\.com/, route =>
    route.abort()
  );
  await page.route('**/api', route => route.fulfill({ json: { token: 'test-token' } }));
  await page.route('**/api/counter', route => {
    if (route.request().method() === 'POST') posts.push(route.request());
    return route.fulfill({ json: { counter: 42 + posts.length } });
  });
  return posts;
}

const saveButton = (page: Page) => page.locator('input[type=button]', { hasText: 'Save Cue to file' });
const warning = (page: Page) => page.getByTestId('timing-warning');
const durationsNotice = (page: Page) => page.getByTestId('durations-notice');

async function fillForm(page: Page, trackList: string, regionsList = '') {
  await page.getByLabel('Performer:').fill('Kreator');
  await page.getByLabel('Title:').fill('Outcast');
  await page.getByLabel('File name:').fill('outcast.mp3');
  await page.getByLabel('Tracklist:').fill(trackList);
  if (regionsList) await page.getByLabel('Timings:').fill(regionsList);
}

async function save(page: Page) {
  const [download] = await Promise.all([page.waitForEvent('download'), saveButton(page).click()]);
  return download;
}

test.beforeEach(async ({ page }) => {
  await stubNetwork(page);
});

test('a tracklist without timings shows the missing warning, and Save still downloads the cue', async ({ page }) => {
  await page.goto('/');
  await fillForm(page, 'Forever\nPhobia\nWhatever It May Take');

  await expect(warning(page)).toBeVisible();
  await expect(warning(page)).toHaveAttribute('data-warning', 'missing');
  await expect(warning(page)).toContainText('No timings found: every track starts at 00:00:00.');
  await expect(warning(page).getByRole('link', { name: 'Help' })).toHaveAttribute('href', '/help');
  await expect(durationsNotice(page)).toHaveCount(0);

  await expect(saveButton(page)).toBeEnabled();
  const download = await save(page);
  expect(download.suggestedFilename()).toBe('outcast.cue');
});

test('a tracklist of track lengths shows the converted notice', async ({ page }) => {
  await page.goto('/');
  await fillForm(page, 'Song A 4:11\nSong B 4:03\nSong C 3:32');

  await expect(durationsNotice(page)).toBeVisible();
  await expect(durationsNotice(page)).toHaveText(
    'These looked like track lengths, so they were converted to start times.'
  );
  await expect(warning(page)).toHaveCount(0);
  await expect(page.locator('#cue')).toHaveValue(/INDEX 01 04:11:00/);
});

test('good input shows no warning or notice', async ({ page }) => {
  await page.goto('/');
  await fillForm(page, 'Forever\nPhobia\nWhatever It May Take', '00:00:00\n03:23:00\n05:47:00');

  await expect(page.locator('#cue')).toHaveValue(/INDEX 01 05:47:00/);
  await expect(warning(page)).toHaveCount(0);
  await expect(durationsNotice(page)).toHaveCount(0);
});

test('the warning goes away once timings are added', async ({ page }) => {
  await page.goto('/');
  await fillForm(page, 'Forever\nPhobia');
  await expect(warning(page)).toHaveAttribute('data-warning', 'missing');

  await page.getByLabel('Timings:').fill('00:00:00\n03:23:00');
  await expect(warning(page)).toHaveCount(0);
});

test('each save sends the clientId, appVersion and diagnostics; an identical re-save downloads but sends no POST', async ({
  page
}) => {
  const posts = await stubNetwork(page);
  await page.goto('/');
  await fillForm(page, 'Forever\nPhobia\nWhatever It May Take');

  const [firstPost] = await Promise.all([page.waitForRequest(r => r.method() === 'POST'), save(page)]);
  const first = firstPost.postDataJSON();
  expect(first.clientId).toMatch(uuidPattern);
  expect(first.appVersion).toMatch(appVersionPattern);
  expect(first.diagnostics).toEqual({ timingWarning: 'missing', durationsConverted: false, timingsSource: 'none' });
  expect(first.cue).toContain('TITLE "Whatever It May Take"');
  expect(await page.evaluate(() => window.localStorage.getItem('clientId'))).toBe(first.clientId);

  // identical re-save: the file is downloaded again, but nothing is posted
  const resaved = await save(page);
  expect(resaved.suggestedFilename()).toBe('outcast.cue');

  // a changed cue is posted again, with the same clientId; any POST of the re-save would have come before it
  await page.getByLabel('Timings:').fill('00:00:00\n03:23:00\n05:47:00');
  const [thirdPost] = await Promise.all([page.waitForRequest(r => r.method() === 'POST'), save(page)]);
  const third = thirdPost.postDataJSON();
  expect(third.clientId).toBe(first.clientId);
  expect(third.diagnostics).toEqual({ timingWarning: 'none', durationsConverted: false, timingsSource: 'timingsBox' });
  expect(posts).toHaveLength(2);
});
