import { expect, test, type Page, type Request } from './fixtures';

/**
 * The output panel (PR 3 of the redesign): its header (summary, Copy, Download), Copy as a save, the quiet Restore
 * button, the timing warning over the cue, the full-viewport layout and the empty state.
 */

let posts: Request[];

/** Stubs the counter API (never bump the public counter from tests); each accepted POST counts one more. */
async function stubNetwork(page: Page) {
  posts = [];
  await page.route('**/api', route => route.fulfill({ json: { token: 'test-token' } }));
  await page.route('**/api/counter', route => {
    if (route.request().method() !== 'POST') return route.fulfill({ json: { counter: 42 } });
    posts.push(route.request());
    return route.fulfill({ json: { counter: 42 + posts.length } });
  });
}

const isCounterPost = (request: Request) => request.method() === 'POST' && request.url().endsWith('/api/counter');
const copyButton = (page: Page) => page.getByRole('button', { name: 'Copy', exact: true });
const downloadButton = (page: Page) => page.getByRole('button', { name: 'Download .cue' });
const restoreButton = (page: Page) => page.getByRole('button', { name: 'Restore last cue' });
const copyStatus = (page: Page) => page.getByTestId('copy-status');
const summary = (page: Page) => page.getByTestId('track-summary');

const fiveTracks = [
  '01. Bonobo – Kerala 00:00',
  '02. Four Tet – Baby 05:12',
  '03. Floating Points – Ratio 09:47',
  '04. Caribou – Never Come Back 15:30',
  '05. Jon Hopkins – Emerald Rush 23:55'
].join('\n');

async function fillForm(page: Page, trackList = fiveTracks, title = 'Live at Glastonbury') {
  await page.getByLabel('Performer:').fill('Various');
  await page.getByLabel('Title:').fill(title);
  await page.getByLabel('File name:').fill('mix.mp3');
  await page.getByLabel('Tracklist:').fill(trackList);
}

async function box(page: Page, selector: string) {
  const b = await page.locator(selector).first().boundingBox();
  if (!b) throw new Error(`${selector} has no box`);
  return b;
}

/** Makes the clipboard refuse every write, as without permission or in an insecure context. */
async function refuseClipboard(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: () => Promise.reject(new DOMException('Write permission denied.', 'NotAllowedError')),
        readText: () => Promise.reject(new DOMException('Read permission denied.', 'NotAllowedError'))
      }
    });
  });
}

test.beforeEach(async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await stubNetwork(page);
});

// --- A3.1 the output header --------------------------------------------------------------------------------------------

test('the output header sums up the tracks, with Copy and the primary Download on its right', async ({ page }) => {
  await page.goto('/');
  // nothing to sum up yet
  await expect(summary(page)).toHaveText('');

  await fillForm(page);
  await expect(summary(page)).toHaveText('5 tracks · last at 23:55');
  await fillForm(page, 'Kerala 05:00');
  await expect(summary(page)).toHaveText('1 track');
  // minutes past 59 stay as they are
  await fillForm(page, 'Kerala 00:00\nBaby 112:04');
  await expect(summary(page)).toHaveText('2 tracks · last at 112:04');

  // one row above the cue: the summary on the left, Copy then Download on the right, level with each other
  const header = await box(page, '.output-header');
  const cue = await box(page, '#cue');
  const copy = await box(page, '.btn-copy-cue');
  const download = await box(page, '.btn-save-cue');
  const sum = await box(page, '[data-testid=track-summary]');
  expect(header.y + header.height).toBeLessThanOrEqual(cue.y);
  expect(sum.x + sum.width).toBeLessThanOrEqual(copy.x);
  expect(copy.x + copy.width).toBeLessThan(download.x);
  expect(Math.abs(download.x + download.width - (cue.x + cue.width))).toBeLessThanOrEqual(1);
  expect(Math.abs(copy.y - download.y)).toBeLessThanOrEqual(1);
  // Download is the primary action (mustard), Copy the secondary one (a hairline)
  await expect(downloadButton(page)).toHaveCSS('background-color', 'rgb(244, 207, 93)');
  await expect(copyButton(page)).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
});

// --- A3.2 Copy ------------------------------------------------------------------------------------------------------------

test('Copy puts exactly the cue on the clipboard, says "Copied" for about 2 s and records the save once', async ({
  page
}) => {
  await page.goto('/');
  await expect(page.getByTestId('cues-counter')).toMatchAriaSnapshot('- paragraph: 42 cues made');
  await fillForm(page);
  const cue = (await page.locator('#cue').textContent()) ?? '';

  const [post] = await Promise.all([page.waitForRequest(isCounterPost), copyButton(page).click()]);
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(cue);

  // announced politely, in place of the summary
  await expect(copyStatus(page)).toHaveAttribute('aria-live', 'polite');
  await expect(copyStatus(page)).toHaveText('Copied');
  await expect(summary(page)).toHaveCSS('opacity', '0');
  await page.waitForTimeout(1500);
  await expect(copyStatus(page)).toHaveText('Copied');
  await expect(copyStatus(page)).toHaveText('', { timeout: 1500 });
  await expect(summary(page)).toHaveCSS('opacity', '1');

  // the same save as Download's: the POST body, the counter, the last cue
  const body = post.postDataJSON();
  expect(body).toMatchObject({
    performer: 'Various',
    title: 'Live at Glastonbury',
    fileName: 'mix.mp3',
    fileType: 'MP3',
    trackList: fiveTracks,
    regionsList: '',
    cue
  });
  expect(Object.keys(body).sort()).toEqual(
    [
      'appVersion',
      'clientId',
      'cue',
      'diagnostics',
      'fileName',
      'fileType',
      'performer',
      'regionsList',
      'saveSource',
      'title',
      'trackList'
    ].sort()
  );
  expect(body.saveSource).toBe('copy');
  await expect(page.getByTestId('cues-counter')).toMatchAriaSnapshot('- paragraph: 43 cues made');
  await expect(restoreButton(page)).toBeEnabled();

  // copied again: on the clipboard again, not posted again
  await copyButton(page).click();
  await expect(copyStatus(page)).toHaveText('Copied');
  await page.waitForTimeout(500);
  expect(posts).toHaveLength(1);
});

test('Copy and Download post the same body for the same cue, but for saveSource', async ({ page }) => {
  await page.goto('/');
  await fillForm(page);
  const [copied] = await Promise.all([page.waitForRequest(isCounterPost), copyButton(page).click()]);
  // another cue, then back: Download posts the first one's twin
  await fillForm(page, fiveTracks, 'Live at Glastonbury 2');
  await expect(page.locator('#cue')).toHaveText(/Glastonbury 2/);
  const [downloaded] = await Promise.all([
    page.waitForRequest(isCounterPost),
    page.waitForEvent('download'),
    downloadButton(page).click()
  ]);
  const a = copied.postDataJSON();
  const b = downloaded.postDataJSON();
  expect([a.saveSource, b.saveSource]).toEqual(['copy', 'download']);
  expect({ ...b, title: a.title, cue: a.cue, saveSource: a.saveSource }).toEqual(a);
});

test('copy then download of the same cue posts it once', async ({ page }) => {
  await page.goto('/');
  await fillForm(page);
  await Promise.all([page.waitForResponse(res => isCounterPost(res.request())), copyButton(page).click()]);
  await Promise.all([page.waitForEvent('download'), downloadButton(page).click()]);
  await page.waitForTimeout(500);
  expect(posts).toHaveLength(1);
});

test('when the clipboard refuses, Copy says so and saves nothing', async ({ page }) => {
  await refuseClipboard(page);
  await page.goto('/');
  await fillForm(page);
  await copyButton(page).click();
  await expect(copyStatus(page)).toHaveText('Couldn’t copy. Select the text instead.');
  await page.waitForTimeout(500);
  expect(posts).toHaveLength(0);
  // no last cue was kept, and the counter did not move
  await expect(restoreButton(page)).toBeDisabled();
  await expect(page.getByTestId('cues-counter')).toMatchAriaSnapshot('- paragraph: 42 cues made');
});

for (const width of [390, 761, 800, 900, 1024, 1440]) {
  test(`at ${width}x900 the copy failure shows whole, in the output column, clear of the buttons, moving nothing`, async ({
    page
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await refuseClipboard(page);
    await page.goto('/');
    await fillForm(page);
    await expect(summary(page)).toHaveText('5 tracks · last at 23:55');
    const headerBefore = await box(page, '.output-header');
    const cueBefore = await box(page, '#cue');
    await copyButton(page).click();
    const text = page.locator('.status-text');
    await expect(text).toHaveText('Couldn’t copy. Select the text instead.');
    // its entrance over
    await expect.poll(() => text.evaluate(el => el.getAnimations().every(a => a.playState === 'finished'))).toBe(true);

    // whole: nothing cut, by the text's own box or any box around it
    const cut = await text.evaluate(el => {
      const rect = el.getBoundingClientRect();
      const clippedBy: string[] = [];
      for (let up = el.parentElement; up && up !== document.body; up = up.parentElement) {
        const style = getComputedStyle(up);
        if (style.overflowX === 'visible' && style.overflowY === 'visible') continue;
        const r = up.getBoundingClientRect();
        if (rect.left < r.left || rect.right > r.right || rect.top < r.top || rect.bottom > r.bottom)
          clippedBy.push(up.className);
      }
      return {
        overflow: el.scrollWidth - el.clientWidth,
        textOverflow: getComputedStyle(el).textOverflow,
        clippedBy,
        inViewport: rect.left >= 0 && rect.right <= window.innerWidth
      };
    });
    expect(cut).toEqual({ overflow: 0, textOverflow: 'clip', clippedBy: [], inViewport: true });

    // in the output column, inside the header, and clear of the buttons: beside them, or on a line below them
    const status = await box(page, '.status-text');
    const header = await box(page, '.output-header');
    const column = await box(page, '.panel-right');
    const copy = await box(page, '.btn-copy-cue');
    const download = await box(page, '.btn-save-cue');
    expect(status.x).toBeGreaterThanOrEqual(column.x);
    expect(status.x + status.width).toBeLessThanOrEqual(column.x + column.width);
    expect(status.y).toBeGreaterThanOrEqual(header.y);
    expect(status.y + status.height).toBeLessThanOrEqual(header.y + header.height);
    for (const button of [copy, download]) {
      const apart =
        status.x + status.width <= button.x ||
        status.x >= button.x + button.width ||
        status.y >= button.y + button.height ||
        status.y + status.height <= button.y;
      expect(apart).toBe(true);
    }
    // on one line: the header is wide enough beside the buttons, or it gives the status a line of its own
    const lineHeight = await text.evaluate(el => parseFloat(getComputedStyle(el).lineHeight));
    expect(status.height).toBeLessThan(lineHeight * 1.5);
    // the cue still starts level with the first field, whatever the header's layout
    if (width > 760) expect((await box(page, '#cue')).y).toBe((await box(page, '#performer')).y);
    // and showing it moved nothing: the header and the cue are where they were
    expect(header).toEqual(headerBefore);
    expect(await box(page, '#cue')).toEqual(cueBefore);
  });
}

test('without the Clipboard API (an insecure context), Copy says so and saves nothing', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }));
  await page.goto('/');
  await fillForm(page);
  await copyButton(page).click();
  await expect(copyStatus(page)).toContainText('Couldn’t copy');
  await page.waitForTimeout(500);
  expect(posts).toHaveLength(0);
});

test('Copy is disabled while there is no cue', async ({ page }) => {
  await page.goto('/');
  await expect(copyButton(page)).toBeDisabled();
  await page.getByLabel('Performer:').fill('Various');
  await expect(copyButton(page)).toBeEnabled();
  await page.getByLabel('Performer:').fill('');
  await expect(copyButton(page)).toBeDisabled();
});

// --- A3.4 Restore last cue -----------------------------------------------------------------------------------------------

test('Restore last cue is a quiet text button above the form', async ({ page }) => {
  await page.goto('/');
  const restore = await box(page, '.btn-load-cue');
  const performer = await box(page, '#performer');
  expect(restore.y + restore.height).toBeLessThanOrEqual(performer.y);
  // no fill, no visible border: text only, in the secondary text colour
  await expect(restoreButton(page)).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(restoreButton(page)).toHaveCSS('border-top-color', 'rgba(0, 0, 0, 0)');
});

// --- A3.5 the timing warning ---------------------------------------------------------------------------------------------

test('the timing warning appears over the cue without moving it, rising in with the custom curve', async ({ page }) => {
  await page.goto('/');
  await fillForm(page, 'Forever\nPhobia\nWhatever It May Take');
  await expect(page.getByTestId('timing-warning')).toBeHidden();
  const before = await box(page, '#cue');
  await expect(page.getByTestId('timing-warning')).toBeVisible();
  expect(await box(page, '#cue')).toEqual(before);

  // in the output panel, over the cue's bottom
  const warning = await box(page, '[data-testid=timing-warning]');
  expect(warning.y).toBeGreaterThan(before.y);
  expect(warning.y + warning.height).toBeLessThanOrEqual(before.y + before.height);
  expect(warning.x).toBeGreaterThanOrEqual(before.x);
  expect(warning.x + warning.width).toBeLessThanOrEqual(before.x + before.width);
  await expect(page.getByTestId('timing-warning')).toHaveCSS('animation-name', 'enter');
  await expect(page.getByTestId('timing-warning')).toHaveCSS(
    'animation-timing-function',
    'cubic-bezier(0.16, 1, 0.3, 1)'
  );
  // the live region stays the same
  await expect(page.locator('.timing-warning')).toHaveAttribute('role', 'status');

  // the durations notice too
  await page.getByLabel('Tracklist:').fill('Forever 3:23\nPhobia 2:24\nWhatever It May Take 4:41');
  await expect(page.getByTestId('durations-notice')).toBeVisible();
  expect(await box(page, '#cue')).toEqual(before);
});

test("the timing warning never blocks the cue's scrollbars: the pointer reaches the cue through it", async ({
  page
}) => {
  await page.goto('/');
  // no timings, and a line too long for the box: the cue scrolls sideways, under the warning
  const long = `${'A very long track title that does not fit '.repeat(6)}`;
  await fillForm(page, Array.from({ length: 60 }, (_, i) => `${long} ${i}`).join('\n'));
  const warning = page.getByTestId('timing-warning');
  await expect(warning).toBeVisible();
  await expect(warning).toHaveCSS('opacity', '1');
  const cue = page.locator('#cue');
  expect(await cue.evaluate(el => el.scrollWidth > el.clientWidth)).toBe(true);

  const hits = (x: number, y: number) =>
    page.evaluate(
      ([x, y]) => {
        // the cue's text is in elements of its own: a point on any of them is on the cue
        const el = document.elementFromPoint(x, y);
        return el?.closest('#cue')?.id || el?.id || el?.tagName.toLowerCase();
      },
      [x, y]
    );
  const w = await box(page, '[data-testid=timing-warning]');
  const c = await box(page, '#cue');
  // on the warning itself, away from its link, and along the box's bottom edge and right edge (the scrollbars)
  expect(await hits(w.x + 4, w.y + w.height - 4)).toBe('cue');
  expect(await hits(w.x + w.width / 2, w.y + 4)).toBe('cue');
  expect(await hits(c.x + c.width / 2, c.y + c.height - 3)).toBe('cue');
  expect(await hits(c.x + 12, c.y + c.height - 12)).toBe('cue');
  expect(await hits(c.x + c.width - 3, c.y + c.height - 12)).toBe('cue');
  // the link stays clickable
  const link = await box(page, '[data-testid=timing-warning] a');
  expect(await hits(link.x + link.width / 2, link.y + link.height / 2)).toBe('a');

  // and the warning keeps clear of the scrollbars' gutters
  const inner = await cue.evaluate(el => {
    const r = el.getBoundingClientRect();
    return { right: r.left + el.clientLeft + el.clientWidth, bottom: r.top + el.clientTop + el.clientHeight };
  });
  expect(w.x + w.width).toBeLessThanOrEqual(inner.right);
  expect(w.y + w.height).toBeLessThanOrEqual(inner.bottom);
});

test('no entrance motion under prefers-reduced-motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await fillForm(page, 'Forever\nPhobia');
  await expect(page.getByTestId('timing-warning')).toBeVisible();
  await expect(page.getByTestId('timing-warning')).toHaveCSS('animation-name', 'none');
  await copyButton(page).click();
  await expect(page.locator('.status-text')).toHaveCSS('animation-name', 'none');
});

// --- A3.6 the page fills the viewport ------------------------------------------------------------------------------------

const fiftyTracks = Array.from(
  { length: 50 },
  (_, i) => `${String(i + 1).padStart(2, '0')}. Artist ${i + 1} – Track ${i + 1} ${String(i * 3).padStart(2, '0')}:00`
).join('\n');

const pageScrolls = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollHeight > document.documentElement.clientHeight);

test('at 1440x900 the page fills the viewport without scrolling, empty or with 50 tracks', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  // the site renders in the browser (ssr = false): an empty shell at `load` would not scroll either
  await expect(page.locator('#cue')).toBeVisible();
  expect(await pageScrolls(page)).toBe(false);
  // the boxes reach down to the viewport's bottom margin: the layout fills it, not an approximate height
  const cue = await box(page, '#cue');
  expect(cue.y + cue.height).toBeGreaterThan(850);
  expect(cue.y + cue.height).toBeLessThanOrEqual(900);

  await fillForm(page, fiftyTracks);
  await expect(summary(page)).toHaveText(/^50 tracks · last at \d+:\d\d$/);
  expect(await pageScrolls(page)).toBe(false);
  expect(await box(page, '#cue')).toEqual(cue);
  // the boxes scroll inside
  for (const selector of ['#trackList', '#cue']) {
    const [scrollHeight, clientHeight] = await page
      .locator(selector)
      .evaluate(el => [el.scrollHeight, el.clientHeight]);
    expect(scrollHeight, selector).toBeGreaterThan(clientHeight);
  }
});

test('the help page still grows past the viewport and scrolls', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/help');
  // the site renders in the browser (ssr = false): at `load` the page is still an empty shell, its content mounts later
  await expect(page.getByRole('heading', { name: 'Nero Burning ROM' })).toBeAttached();
  expect(await pageScrolls(page)).toBe(true);
});

// --- A3.7 the empty state --------------------------------------------------------------------------------------------------

test('every field has a placeholder that shows its format', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByLabel('Performer:')).toHaveAttribute('placeholder', 'e.g. Bonobo');
  await expect(page.getByLabel('Title:')).toHaveAttribute('placeholder', 'e.g. Live at Glastonbury');
  await expect(page.getByLabel('File name:')).toHaveAttribute('placeholder', 'e.g. mix.mp3');
  const trackList = await page.getByLabel('Tracklist:').getAttribute('placeholder');
  expect(trackList?.split('\n')).toEqual([
    '01. Bonobo – Kerala 00:00',
    '02. Four Tet – Baby 05:12',
    '03. Floating Points – Ratio 09:47'
  ]);
  const timings = await page.getByLabel('Timings:').getAttribute('placeholder');
  expect(timings?.split('\n')[0]).toBe('0.000000\t0.000000\t1');
});

test('the empty cue shows what to do and a dimmed example, gone once there is a cue', async ({ page }) => {
  await page.goto('/');
  const empty = page.getByTestId('cue-empty');
  await expect(empty.getByText('Paste a tracklist to get its cue here.')).toBeVisible();
  await expect(page.locator('#cue')).toHaveAttribute('aria-describedby', 'cue-empty-hint');
  // the example is decoration: hidden from screen readers, not selectable, not the cue's text
  const example = empty.locator('pre');
  await expect(example).toHaveAttribute('aria-hidden', 'true');
  await expect(example).toContainText('PERFORMER "Bonobo"');
  await expect(example).toHaveCSS('user-select', 'none');
  await expect(page.locator('#cue')).toHaveText('');

  await page.getByLabel('Performer:').fill('Various');
  await expect(empty).toHaveCount(0);
  // the hint goes with it: the cue is described by the track lit instead, nothing while none is
  await expect(page.locator('#cue')).toHaveAttribute('aria-describedby', 'linked-track');
  await expect(page.locator('#cue')).toHaveAccessibleDescription('');
});

test('the cue looks read-only by its surface and cursor, with no read-only image', async ({ page }) => {
  const images: string[] = [];
  page.on('request', request => {
    if (request.resourceType() === 'image') images.push(request.url());
  });
  await page.goto('/');
  await fillForm(page);
  // output, not a field: nothing in it can be edited
  expect(
    await page
      .locator('#cue')
      .evaluate(el => !!((el as HTMLElement).isContentEditable || el.querySelector('[contenteditable]')))
  ).toBe(false);
  await expect(page.locator('#cue')).toHaveCSS('cursor', 'default');
  await expect(page.locator('#cue')).toHaveCSS('background-image', 'none');
  const field = await page.locator('#performer').evaluate(el => getComputedStyle(el).backgroundColor);
  await expect(page.locator('#cue')).not.toHaveCSS('background-color', field);
  expect(images.filter(url => url.includes('read-only'))).toEqual([]);
});
