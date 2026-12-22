import { expect, test, type Page } from './fixtures';

async function stubNetwork(page: Page) {
  await page.route('**/api', route => route.fulfill({ json: { token: 'test-token' } }));
  await page.route('**/api/counter', route => route.fulfill({ json: { counter: 48213 } }));
}

test.beforeEach(async ({ page }) => {
  await stubNetwork(page);
});

async function fillForm(page: Page, { title = 'Outcast', timings = '00:00:00\n03:23:00' } = {}) {
  await page.getByLabel('Performer:').fill('Kreator');
  await page.getByLabel('Title:').fill(title);
  await page.getByLabel('File name:').fill('outcast.mp3');
  await page.getByLabel('Tracklist:').fill('Forever\nPhobia');
  await page.getByLabel('Timings:').fill(timings);
}

// --- A1.1 focus indicator -------------------------------------------------------------------------------------------

type Ring = { name: string; outlineStyle: string; outlineWidth: number; outlineColor: string; behind: string };

/** The focused element's outline, and the first opaque background behind it (where the offset ring is drawn). */
const focusRing = (page: Page): Promise<Ring> =>
  page.evaluate(() => {
    const el = document.activeElement as HTMLElement;
    const style = getComputedStyle(el);
    let behind = 'rgb(255, 255, 255)';
    for (let node = el.parentElement; node; node = node.parentElement) {
      const color = getComputedStyle(node).backgroundColor;
      if (color !== 'rgba(0, 0, 0, 0)' && color !== 'transparent') {
        behind = color;
        break;
      }
    }
    const name =
      el.id ||
      (el as HTMLInputElement).value ||
      el.querySelector('svg title')?.textContent ||
      el.textContent?.trim() ||
      el.tagName;
    return {
      name,
      outlineStyle: style.outlineStyle,
      outlineWidth: parseFloat(style.outlineWidth),
      outlineColor: style.outlineColor,
      behind
    };
  });

const luminance = (rgb: string) => {
  const [r, g, b] = (rgb.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
  const channel = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

function expectVisibleRing(ring: Ring) {
  expect(ring.outlineStyle, ring.name).not.toBe('none');
  expect(ring.outlineWidth, ring.name).toBeGreaterThanOrEqual(2);
  expect(
    contrast(ring.outlineColor, ring.behind),
    `${ring.name}: ${ring.outlineColor} on ${ring.behind}`
  ).toBeGreaterThanOrEqual(3);
}

/** Tabs through the whole page, round and back, checking each focused element's ring; returns their names. */
async function tabThrough(page: Page) {
  // gives the document focus (a page nothing has focused yet ignores Tab), keeping the starting point
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  const names: string[] = [];
  // Tab from wherever focus is, past the page's end and around again (the browser parks focus on the body there)
  for (let i = 0; i < 30; i++) {
    await page.keyboard.press('Tab');
    const onBody = await page.evaluate(() => !document.activeElement || document.activeElement === document.body);
    if (onBody) continue;
    const ring = await focusRing(page);
    if (!names.includes(ring.name)) names.push(ring.name);
    expectVisibleRing(ring);
  }
  return names;
}

test('every control and link of the form page shows a focus ring of at least 3:1 on keyboard focus', async ({
  page
}) => {
  await page.goto('/');
  await fillForm(page);
  // a saved cue enables "Restore last cue", so it is in the tab order too
  await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download .cue' }).click()]);
  await expect(page.getByRole('button', { name: 'Restore last cue' })).toBeEnabled();

  const names = await tabThrough(page);
  expect(names).toEqual(
    expect.arrayContaining([
      'Cuegenerator',
      'Feedback',
      'Copy',
      'Download .cue',
      'Restore last cue',
      'performer',
      'title',
      'fileName',
      'fileType',
      'trackList',
      'Help',
      'regionsList',
      'cue'
    ])
  );
});

test("the timing warning's Help link shows a focus ring of at least 3:1 on the warning's background", async ({
  page
}) => {
  await page.goto('/');
  await fillForm(page, { timings: '' });
  await expect(page.getByTestId('timing-warning')).toBeVisible();
  // the warning floats over the cue, and follows it in the tab order
  await page.locator('#cue').focus();
  await page.keyboard.press('Tab');
  await expect(page.getByTestId('timing-warning').getByRole('link', { name: 'Help' })).toBeFocused();
  expectVisibleRing(await focusRing(page));
});

test('every link of the help page shows a focus ring of at least 3:1 on keyboard focus', async ({ page }) => {
  await page.goto('/help');
  // the site renders in the browser (ssr = false): at `load` the page is still an empty shell, its content mounts later
  await expect(page.getByRole('heading', { name: 'Nero Burning ROM' })).toBeAttached();
  const names = await tabThrough(page);
  expect(names).toEqual(
    expect.arrayContaining([
      'Cuegenerator',
      'Feedback',
      'Adobe Audition',
      'Audacity',
      'Sony Sound Forge',
      'Nero Burning ROM'
    ])
  );
});

// --- A1.4 the Timings Help link -------------------------------------------------------------------------------------

test("the Timings label's Help link is reached by Tab, between Tracklist and Timings", async ({ page }) => {
  await page.goto('/');
  const help = page.locator('label[for=regionsList]').getByRole('link', { name: 'Help' });
  await expect(help).not.toHaveAttribute('tabindex');
  await page.getByLabel('Tracklist:').focus();
  await page.keyboard.press('Tab');
  await expect(help).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('Timings:')).toBeFocused();
});

// --- A1.2 mobile layout ---------------------------------------------------------------------------------------------

const longTitle =
  'Outcast (Deluxe Remastered Edition with Bonus Tracks, Live Recordings from the 1997 European Tour and Rare Demos)';

async function box(page: Page, selector: string) {
  const b = await page.locator(selector).first().boundingBox();
  if (!b) throw new Error(`${selector} has no box`);
  return b;
}

async function expectNoHorizontalPageScroll(page: Page, width: number) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  expect(await page.evaluate(() => (window.scrollTo(1000, 0), window.scrollX))).toBe(0);
}

/** The cue keeps one line per cue line: no wrapping, its own box scrolls sideways. */
async function expectCueLinesUnwrapped(page: Page) {
  const cue = page.locator('#cue');
  await expect(cue).toHaveCSS('white-space', 'pre');
  await expect(cue).toHaveText(new RegExp(`TITLE "${longTitle.replace(/[()]/g, '\\$&')}"`));
  const [scrollWidth, clientWidth] = await cue.evaluate(el => [el.scrollWidth, el.clientWidth]);
  expect(scrollWidth).toBeGreaterThan(clientWidth);
}

for (const width of [360, 390, 760]) {
  test(`at ${width}px the form and the cue stack in one column, with no horizontal page scroll`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/');
    await expect(page.getByTestId('cues-counter')).toMatchAriaSnapshot('- paragraph: 48,213 cues made');
    await fillForm(page, { title: longTitle });

    // form first, the cue after it, both full width
    const timings = await box(page, '#regionsList');
    const performer = await box(page, '#performer');
    const cue = await box(page, '#cue');
    expect(cue.y).toBeGreaterThanOrEqual(timings.y + timings.height);
    expect(cue.x).toBeLessThan(performer.x);
    expect(cue.height).toBeGreaterThan(100);

    // nothing sticks out of the viewport: header, buttons, fields, cue
    for (const selector of [
      'header .logo svg',
      '[data-testid=cues-counter]',
      'a:text-is("Feedback")',
      'button:text-is("Copy")',
      'button:text-is("Download .cue")',
      'button:text-is("Restore last cue")',
      '#performer',
      '#regionsList',
      '#cue'
    ]) {
      const b = await box(page, selector);
      expect(b.x, selector).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width, selector).toBeLessThanOrEqual(width);
    }
    await expectNoHorizontalPageScroll(page, width);
    await expectCueLinesUnwrapped(page);
  });
}

for (const width of [761, 1440]) {
  test(`at ${width}px the form and the cue stay side by side, the cue lines unwrapped`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await fillForm(page, { title: longTitle });
    const performer = await box(page, '#performer');
    const cue = await box(page, '#cue');
    expect(cue.x).toBeGreaterThanOrEqual(performer.x + performer.width);
    expect(cue.y).toBeLessThan(performer.y + performer.height);
    await expectNoHorizontalPageScroll(page, width);
    await expectCueLinesUnwrapped(page);
  });
}

// --- A1.6 help page images ------------------------------------------------------------------------------------------

test('at 360px the help images fit the viewport, keep their size attributes, and all but the first load lazily', async ({
  page
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/help');
  // the site renders in the browser (ssr = false): at `load` the page is still an empty shell, its content mounts later
  await expect(page.getByRole('heading', { name: 'Nero Burning ROM' })).toBeAttached();
  const images = page.locator('img[src*="images/help/"]');
  const count = await images.count();
  expect(count).toBe(12);
  for (let i = 0; i < count; i++) {
    const image = images.nth(i);
    await expect(image).toHaveAttribute('width', /^\d+$/);
    await expect(image).toHaveAttribute('height', /^\d+$/);
    if (i === 0) await expect(image).not.toHaveAttribute('loading', 'lazy');
    else await expect(image).toHaveAttribute('loading', 'lazy');
    const b = await image.boundingBox();
    expect(b, `image ${i}`).not.toBeNull();
    expect(b!.x + b!.width, `image ${i}`).toBeLessThanOrEqual(360);
    // the aspect ratio of its width and height attributes is kept
    const [w, h] = await image.evaluate(el => [Number(el.getAttribute('width')), Number(el.getAttribute('height'))]);
    expect(Math.abs(b!.width / b!.height - w / h), `image ${i}`).toBeLessThan(0.03);
  }
  await expectNoHorizontalPageScroll(page, 360);
});
