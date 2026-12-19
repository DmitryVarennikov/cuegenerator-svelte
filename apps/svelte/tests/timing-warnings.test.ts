import { expect, test, type Page, type Request } from '@playwright/test';

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const appVersionPattern = /^[A-Za-z0-9._-]{1,64}$/;
// a warning shows only once it has stayed for 1s (src/timing-warning.ts), so wait past that before checking it is absent
const pastWarningDelayMs = 1500;

let posts: Request[];
let failNextPosts: number;
let tokensIssued: number;
let expireNextPosts: number;

/** Stubs the counter API (never bump the public counter from tests) and blocks analytics. */
async function stubNetwork(page: Page) {
  posts = [];
  failNextPosts = 0;
  tokensIssued = 0;
  expireNextPosts = 0;
  await page.route(/google-analytics\.com|googletagmanager\.com|firebase(installations)?\.googleapis\.com/, route =>
    route.abort()
  );
  await page.route('**/api', route => route.fulfill({ json: { token: `test-token-${++tokensIssued}` } }));
  await page.route('**/api/counter', route => {
    if (route.request().method() !== 'POST') return route.fulfill({ json: { counter: 42 } });
    posts.push(route.request());
    if (expireNextPosts > 0) {
      expireNextPosts--;
      return route.fulfill({ status: 401, json: { error: 'unauthorized' } });
    }
    if (failNextPosts > 0) {
      failNextPosts--;
      return route.fulfill({ status: 500, body: 'Internal Server Error' });
    }
    return route.fulfill({ json: { counter: 42 + posts.length } });
  });
}

const isCounterPost = (request: Request) => request.method() === 'POST' && request.url().endsWith('/api/counter');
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

async function saveAndPost(page: Page) {
  const [post] = await Promise.all([page.waitForRequest(isCounterPost), save(page)]);
  return post;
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

test('partial and backwards timings show their warning with the Help link', async ({ page }) => {
  await page.goto('/');
  await fillForm(page, '00:00 Song A\n03:00 Song B\nSong C');
  await expect(warning(page)).toHaveAttribute('data-warning', 'partial');
  await expect(warning(page)).toContainText('Some tracks have no start time, so they start at 00:00:00.');
  await expect(warning(page).getByRole('link', { name: 'Help' })).toHaveAttribute('href', '/help');

  await page.getByLabel('Tracklist:').fill('00:00 Song A\n05:00 Song B\n03:00 Song C');
  await expect(warning(page)).toHaveAttribute('data-warning', 'backwards');
  await expect(warning(page)).toContainText('Some times go backwards.');
  await expect(warning(page).getByRole('link', { name: 'Help' })).toHaveAttribute('href', '/help');
});

test('a tracklist of track lengths shows the converted notice', async ({ page }) => {
  await page.goto('/');
  await fillForm(page, 'Song A 4:11\nSong B 4:03\nSong C 3:32');

  await expect(durationsNotice(page)).toBeVisible();
  await expect(durationsNotice(page)).toHaveText(
    'These looked like track lengths, so they were converted to start times.'
  );
  await expect(page.locator('#cue')).toHaveValue(/INDEX 01 04:11:00/);
  await page.waitForTimeout(pastWarningDelayMs);
  await expect(warning(page)).toHaveCount(0);
});

test('good input shows no warning or notice', async ({ page }) => {
  await page.goto('/');
  await fillForm(page, 'Forever\nPhobia\nWhatever It May Take', '00:00:00\n03:23:00\n05:47:00');

  await expect(page.locator('#cue')).toHaveValue(/INDEX 01 05:47:00/);
  await page.waitForTimeout(pastWarningDelayMs);
  await expect(warning(page)).toHaveCount(0);
  await expect(durationsNotice(page)).toHaveCount(0);
});

test('a tracklist pasted just before its timings never shows the warning', async ({ page }) => {
  await page.goto('/');
  // record any warning that shows up, however briefly
  await page.evaluate(() => {
    const seen: string[] = [];
    Object.assign(window, { warningsSeen: seen });
    new MutationObserver(() => {
      const shown = document.querySelector<HTMLElement>('[data-testid=timing-warning]');
      if (shown) seen.push(shown.dataset.warning ?? '');
    }).observe(document.body, { subtree: true, childList: true, attributes: true });
  });
  await fillForm(page, 'Forever\nPhobia\nWhatever It May Take');
  await page.getByLabel('Timings:').fill('00:00:00\n03:23:00\n05:47:00');

  await page.waitForTimeout(pastWarningDelayMs);
  await expect(warning(page)).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { warningsSeen: string[] }).warningsSeen)).toEqual([]);
});

test('the warning goes away at once when timings are added', async ({ page }) => {
  await page.goto('/');
  await fillForm(page, 'Forever\nPhobia');
  await expect(warning(page)).toHaveAttribute('data-warning', 'missing');

  await page.getByLabel('Timings:').fill('00:00:00\n03:23:00');
  await expect(warning(page)).toHaveCount(0, { timeout: 500 });
});

test('each save sends the clientId, appVersion and diagnostics; an identical re-save downloads but sends no POST', async ({
  page
}) => {
  await page.goto('/');
  await fillForm(page, 'Forever\nPhobia\nWhatever It May Take');

  const first = (await saveAndPost(page)).postDataJSON();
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
  const thirdPost = await saveAndPost(page);
  const third = thirdPost.postDataJSON();
  expect(third.clientId).toBe(first.clientId);
  expect(third.diagnostics).toEqual({ timingWarning: 'none', durationsConverted: false, timingsSource: 'timingsBox' });
  // the request event can come before the stub's route handler has recorded the POST
  await expect.poll(() => posts.includes(thirdPost)).toBe(true);
  expect(posts).toHaveLength(2);
});

test('saving the same cue again retries a failed POST', async ({ page }) => {
  await page.goto('/');
  await fillForm(page, 'Forever\nPhobia', '00:00:00\n03:23:00');

  failNextPosts = 1;
  await saveAndPost(page);

  // Nothing on the page shows that the failed POST has settled (the counter already read 42 from the page load), and
  // a save of the same cue while its POST is in flight is skipped as a double click: save again until it is posted.
  await expect(async () => {
    await save(page);
    expect(posts).toHaveLength(2);
  }).toPass();
  await expect(page.getByTitle('cues-counter')).toHaveText('44');
  expect(posts[1].postDataJSON()).toEqual(posts[0].postDataJSON());
  // posted once accepted: saving it again posts nothing
  await save(page);
  await page.waitForTimeout(500);
  expect(posts).toHaveLength(2);
});

test('a save whose token has expired gets a new token and is posted again', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTitle('cues-counter')).toHaveText('42');
  await fillForm(page, 'Forever\nPhobia', '00:00:00\n03:23:00');

  expireNextPosts = 1;
  await saveAndPost(page);
  // 44 only once the second POST, with the new token, has been accepted
  await expect(page.getByTitle('cues-counter')).toHaveText('44');
  expect(posts.map(post => post.headers().authorization)).toEqual(['Bearer test-token-1', 'Bearer test-token-2']);
  expect(posts[1].postDataJSON()).toEqual(posts[0].postDataJSON());
  expect(tokensIssued).toBe(2);

  // the retried save counts as posted, so saving the same cue again will not post it
  expect(await page.evaluate(() => window.localStorage.getItem('lastPostedCue'))).toContain('TITLE "Phobia"');
});

test('the save still downloads and posts when the local storage is full', async ({ page }) => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    };
  });
  await page.goto('/');
  await fillForm(page, 'Forever\nPhobia', '00:00:00\n03:23:00');

  const post = (await saveAndPost(page)).postDataJSON();
  expect(post.clientId).toBeUndefined();
  expect(post.appVersion).toMatch(appVersionPattern);
  await expect(page.getByTitle('cues-counter')).toHaveText('43');
});
