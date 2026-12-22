import { expect, test, type Page } from './fixtures';

// Audacity first: free, and the one most people use; the step counts are the screenshots each app has
const apps = [
  { id: 'audacity', name: 'Audacity', steps: 3 },
  { id: 'adobe_audition', name: 'Adobe Audition', steps: 5 },
  { id: 'sony_sound_forge', name: 'Sony Sound Forge', steps: 3 },
  { id: 'nero_burning_rom', name: 'Nero Burning ROM', steps: 1 }
];

const normalize = (text: string) => text.replace(/\s+/g, ' ').trim();

async function gotoHelp(page: Page) {
  await page.route('**/api', route => route.fulfill({ json: { token: 'test-token' } }));
  await page.route('**/api/counter', route => route.fulfill({ json: { counter: 48213 } }));
  await page.goto('/help');
  // the site renders in the browser (ssr = false): at `load` the page is still an empty shell. It mounts in one go, so
  // once its last heading shows, every section, screenshot and format is there to read
  await expect(page.getByRole('heading', { name: 'What the Timings box reads' })).toBeVisible();
}

test('the intro says what the Timings box is for, that its times override the tracklist, and links back', async ({
  page
}) => {
  await gotoHelp(page);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const intro = page.locator('article > .prose').first();
  await expect(intro).toContainText('The Timings box takes the start time of each track from your audio editor');
  await expect(intro).toContainText('replace any times written in the tracklist');
  await expect(intro).toContainText('When the Timings box is empty');
  await expect(intro.getByRole('link', { name: 'Back to the generator' })).toHaveAttribute('href', '/');
});

test('the table of contents links to each app, in order, and each link lands on its section', async ({ page }) => {
  await gotoHelp(page);
  const toc = page.getByRole('navigation', { name: 'Audio editors' });
  const links = toc.getByRole('link');
  const names = (await links.allTextContents()).map(normalize);
  expect(names.slice(0, apps.length)).toEqual(apps.map(app => app.name));

  for (const app of apps) {
    const link = toc.getByRole('link', { name: app.name, exact: true });
    await expect(link).toHaveAttribute('href', `#${app.id}`);
    // the anchor resolves to that app's heading, in its own section
    const heading = page.locator(`#${app.id}`);
    await expect(heading).toHaveCount(1);
    await expect(heading).toHaveRole('heading');
    await expect(heading).toHaveText(app.name);
    await link.click();
    await expect(page).toHaveURL(new RegExp(`/help#${app.id}$`));
    await expect(heading).toBeInViewport();
    await page.evaluate(() => window.scrollTo(0, 0));
  }
});

test('the sections come in order: Audacity, Adobe Audition, Sony Sound Forge, Nero Burning ROM', async ({ page }) => {
  await gotoHelp(page);
  const headings = (await page.getByRole('heading', { level: 2 }).allTextContents()).map(normalize);
  expect(headings.slice(0, apps.length)).toEqual(apps.map(app => app.name));
});

test('each app is an ordered list of steps, each step a sentence with its screenshot, alt text saying the step', async ({
  page
}) => {
  await gotoHelp(page);
  for (const app of apps) {
    const section = page.getByRole('region', { name: app.name });
    const lists = section.locator('ol');
    await expect(lists, app.name).toHaveCount(1);
    const steps = lists.locator(':scope > li');
    await expect(steps, app.name).toHaveCount(app.steps);
    for (let i = 0; i < app.steps; i++) {
      const step = steps.nth(i);
      const text = normalize(await step.locator('.step').innerText());
      const images = step.locator('figure img');
      await expect(images, `${app.name} step ${i + 1}`).toHaveCount(1);
      const image = images.first();
      const alt = normalize((await image.getAttribute('alt')) ?? '');
      expect(alt.length, `${app.name} step ${i + 1}`).toBeGreaterThan(10);
      // the alt text is the step's instruction, which the step starts with
      expect(text.startsWith(alt), `${app.name} step ${i + 1}: "${text}" starts with "${alt}"`).toBe(true);
      await expect(image).toHaveAttribute('width', /^\d+$/);
      await expect(image).toHaveAttribute('height', /^\d+$/);
      await expect(image).not.toHaveAttribute('title');
    }
  }
});

test('every screenshot loads, at its own size, and only the first loads eagerly', async ({ page }) => {
  await gotoHelp(page);
  const images = page.locator('img');
  const count = await images.count();
  expect(count).toBe(apps.reduce((sum, app) => sum + app.steps, 0));
  for (let i = 0; i < count; i++) {
    const image = images.nth(i);
    if (i === 0) await expect(image).not.toHaveAttribute('loading', 'lazy');
    else await expect(image).toHaveAttribute('loading', 'lazy');
    await image.scrollIntoViewIfNeeded();
    // a missing file never loads; the width and height attributes are the file's own pixels
    await expect
      .poll(() => image.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0), {
        message: `image ${i}`
      })
      .toBe(true);
    const [natural, attributes] = await image.evaluate((el: HTMLImageElement) => [
      [el.naturalWidth, el.naturalHeight],
      [Number(el.getAttribute('width')), Number(el.getAttribute('height'))]
    ]);
    expect(attributes, `image ${i}`).toEqual(natural);
  }
});

test('the text keeps a reading measure while the screenshots take the full width', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoHelp(page);
  const intro = page.locator('article > .prose p').first();
  const fontSize = parseFloat(await intro.evaluate(el => getComputedStyle(el).fontSize));
  const introWidth = (await intro.boundingBox())!.width;
  // a measure of 36em: about 65 to 75 characters of IBM Plex Sans per line
  expect(introWidth / fontSize).toBeLessThanOrEqual(36.5);
  const article = (await page.locator('article').boundingBox())!;
  const shot = (await page.locator('img').first().boundingBox())!;
  expect(shot.width).toBeGreaterThan(introWidth);
  expect(shot.x + shot.width).toBeLessThanOrEqual(article.x + article.width);
});

test('at 390px the page reads in one column without sideways scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await gotoHelp(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  for (const selector of ['h1', 'article > .prose p', '.steps .step', '.formats code']) {
    const boxes = await page.locator(selector).evaluateAll(els => els.map(el => el.getBoundingClientRect().right));
    for (const right of boxes) expect(right, selector).toBeLessThanOrEqual(390);
  }
  const font = await page
    .locator('.steps .step')
    .first()
    .evaluate(el => getComputedStyle(el).fontFamily);
  expect(font).toMatch(/^"?IBM Plex Sans"?/);
  const code = await page
    .locator('.formats code')
    .first()
    .evaluate(el => getComputedStyle(el).fontFamily);
  expect(code).toMatch(/^"?IBM Plex Mono"?/);
});

test('the formats it lists are the ones the Timings box reads', async ({ page }) => {
  // each example, pasted into the Timings box with two tracks, gives the second track the example's time
  await gotoHelp(page);
  const examples = (await page.locator('.formats code').allTextContents()).map(normalize);
  expect(examples.length).toBeGreaterThanOrEqual(5);
  await page.goto('/');
  await page.getByLabel('Tracklist:').fill('One 00:10\nTwo 00:20');
  for (const example of examples) {
    await page.getByLabel('Timings:').fill(`${firstLineLike(example)}\n${example}`);
    // the second track's INDEX now comes from the example, not from the tracklist's 00:20
    await expect(page.locator('#cue'), example).toHaveText(/TRACK 02[^]*INDEX 01 (?!00:20:00)\d+:\d{2}:\d{2}/);
  }
});

/** A first line of the same format as the example, at time zero, so the box reads the example as its second line. */
function firstLineLike(example: string) {
  return example.replace(/\d/g, '0');
}
