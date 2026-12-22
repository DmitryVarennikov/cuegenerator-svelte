import { expect, test, type Page } from './fixtures';

async function stubNetwork(page: Page) {
  await page.route('**/api', route => route.fulfill({ json: { token: 'test-token' } }));
  await page.route('**/api/counter', route => route.fulfill({ json: { counter: 48213 } }));
}

test.beforeEach(async ({ page }) => {
  await stubNetwork(page);
});

async function fillForm(page: Page, { timings = '00:00:00\n03:23:00' } = {}) {
  await page.getByLabel('Performer:').fill('Kreator');
  await page.getByLabel('Title:').fill('Outcast');
  await page.getByLabel('File name:').fill('outcast.mp3');
  await page.getByLabel('Tracklist:').fill('Forever\nPhobia');
  await page.getByLabel('Timings:').fill(timings);
}

// --- colour helpers: computed rgb()/rgba() strings, WCAG 2.x contrast ------------------------------------------------

type Rgba = [number, number, number, number];
const parse = (color: string): Rgba => {
  const [r, g, b, a = 1] = (color.match(/[\d.]+/g) ?? []).map(Number);
  return [r, g, b, a];
};
/** A translucent colour as it shows over an opaque backdrop. */
const over = (color: string, backdrop: string): Rgba => {
  const [r, g, b, a] = parse(color);
  const [br, bg, bb] = parse(backdrop);
  return [r * a + br * (1 - a), g * a + bg * (1 - a), b * a + bb * (1 - a), 1];
};
const luminance = ([r, g, b]: Rgba) => {
  const channel = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
};
const contrast = (fg: string, bg: string) => {
  const [hi, lo] = [luminance(over(fg, bg)), luminance(parse(bg))].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

const style = (page: Page, selector: string, property: string, pseudo?: string) =>
  page
    .locator(selector)
    .first()
    .evaluate((el, [p, ps]) => getComputedStyle(el, ps).getPropertyValue(p), [property, pseudo] as const);

const pageBackground = (page: Page) => style(page, 'body', 'background-color');

/** A field's fill: the Tracklist's is drawn by the backdrop behind it (its textarea is transparent over it). */
const fill = (page: Page, selector: string) =>
  selector === '#trackList' ? style(page, '.backdrop', 'background-color') : style(page, selector, 'background-color');

// --- A2.1 type ---------------------------------------------------------------------------------------------------------

test('the interface is set in IBM Plex Sans, the tracklist, timings and cue in IBM Plex Mono, all served by the site', async ({
  page
}) => {
  const fontRequests: string[] = [];
  page.on('request', request => {
    if (request.resourceType() === 'font') fontRequests.push(request.url());
  });
  await page.goto('/');
  await fillForm(page);

  for (const selector of [
    'body',
    'label[for=performer]',
    '#performer',
    '#fileType',
    'button',
    '[data-testid=cues-counter]'
  ])
    expect(await style(page, selector, 'font-family'), selector).toMatch(/^"IBM Plex Sans", /);
  for (const selector of ['#trackList', '#regionsList', '#cue'])
    expect(await style(page, selector, 'font-family'), selector).toMatch(/^"IBM Plex Mono", /);

  // the faces really loaded (not a fallback), from the site's own origin
  const loaded = await page.evaluate(async () => {
    await document.fonts.ready;
    return {
      sans400: document.fonts.check('400 16px "IBM Plex Sans"', 'Cue'),
      sans600: document.fonts.check('600 16px "IBM Plex Sans"', 'Cue'),
      mono400: document.fonts.check('400 16px "IBM Plex Mono"', 'Cue'),
      used: [...document.fonts]
        .filter(f => f.status === 'loaded')
        .map(f => `${f.family.replace(/["']/g, '')} ${f.weight}`)
    };
  });
  // check() is also true when no face of the family exists: `used` is what proves the faces loaded
  expect(loaded).toMatchObject({ sans400: true, sans600: true, mono400: true });
  expect(loaded.used).toEqual(expect.arrayContaining(['IBM Plex Sans 400', 'IBM Plex Sans 600', 'IBM Plex Mono 400']));
  const origin = new URL(page.url()).origin;
  expect(fontRequests.length).toBeGreaterThanOrEqual(3);
  for (const url of fontRequests) {
    expect(new URL(url).origin, url).toBe(origin);
    expect(url, url).toMatch(/\.woff2$/);
  }
});

test('the font faces: swap, two weights per family at most, only the latin, latin-ext and cyrillic ranges', async ({
  page
}) => {
  await page.goto('/');
  const faces = await page.evaluate(() =>
    [...document.styleSheets]
      .flatMap(sheet => [...sheet.cssRules])
      .filter((rule): rule is CSSFontFaceRule => rule instanceof CSSFontFaceRule)
      .map(rule => ({
        family: rule.style.getPropertyValue('font-family').replace(/["']/g, ''),
        weight: rule.style.getPropertyValue('font-weight'),
        display: rule.style.getPropertyValue('font-display'),
        range: rule.style.getPropertyValue('unicode-range'),
        src: rule.style.getPropertyValue('src')
      }))
  );
  expect(new Set(faces.map(f => f.family))).toEqual(new Set(['IBM Plex Sans', 'IBM Plex Mono']));
  for (const family of ['IBM Plex Sans', 'IBM Plex Mono']) {
    const weights = new Set(faces.filter(f => f.family === family).map(f => f.weight));
    expect(weights.size, family).toBeGreaterThanOrEqual(1);
    expect(weights.size, family).toBeLessThanOrEqual(2);
  }
  // each face's unicode-range starts as one of the three subsets' (latin: U+0000-00FF, latin-ext: U+0100-02BA,
  // cyrillic: U+0301, U+0400-045F), and each family and weight has all three
  const subsetOf = (range: string) =>
    /^U\+0?-FF\b/i.test(range) || /^U\+0000-00FF\b/i.test(range)
      ? 'latin'
      : /^U\+100-2BA\b/i.test(range) || /^U\+0100-02BA\b/i.test(range)
        ? 'latin-ext'
        : /^U\+301, U\+400-45F\b/i.test(range) || /^U\+0301, U\+0400-045F\b/i.test(range)
          ? 'cyrillic'
          : `other: ${range}`;
  const byFace = new Map<string, string[]>();
  for (const face of faces) {
    expect(face.display, face.src).toBe('swap');
    // one woff2 file, bundled (a relative or root path: never another origin)
    expect(face.src, face.src).toMatch(
      /^url\("?(?:\.{0,2}\/)+(?:_app\/immutable\/assets\/)?[\w.-]+\.woff2"?\) format\("woff2"\)$/
    );
    const key = `${face.family} ${face.weight}`;
    byFace.set(key, [...(byFace.get(key) ?? []), subsetOf(face.range)]);
  }
  for (const [face, subsets] of byFace) expect(subsets.sort(), face).toEqual(['cyrillic', 'latin', 'latin-ext']);
});

test('every form control inherits the page font', async ({ page }) => {
  await page.goto('/');
  // the browsers' own control fonts (13.33px Arial, monospace) are gone: font: inherit
  for (const selector of ['#performer', '#title', '#fileName', '#fileType', '.btn-copy-cue', '.btn-save-cue']) {
    expect(await style(page, selector, 'font-family'), selector).toBe(await style(page, 'body', 'font-family'));
    expect(await style(page, selector, 'font-size'), selector).toBe(await style(page, 'body', 'font-size'));
  }
  // the quiet text button keeps the family, at the labels' size
  expect(await style(page, '.btn-load-cue', 'font-family')).toBe(await style(page, 'body', 'font-family'));
  expect(await style(page, '.btn-load-cue', 'font-size')).toBe(await style(page, 'label[for=performer]', 'font-size'));
  // the mono fields change the family and size only
  for (const selector of ['#trackList', '#regionsList', '#cue'])
    expect(await style(page, selector, 'font-style'), selector).toBe(await style(page, 'body', 'font-style'));
});

// --- A2.2 colour and contrast ---------------------------------------------------------------------------------------

test('the page is a warm near-black, the fields cream, the primary action mustard', async ({ page }) => {
  await page.goto('/');
  await fillForm(page);
  expect(await pageBackground(page)).toBe('rgb(28, 26, 23)');
  for (const selector of ['#performer', '#trackList'])
    expect(await fill(page, selector), selector).toBe('rgb(255, 249, 230)');
  // the Tracklist's text is over its backdrop, which tints a line behind it
  expect(await style(page, '#trackList', 'background-color')).toBe('rgba(0, 0, 0, 0)');
  // the cue is output: a step below the fields' cream
  expect(await style(page, '#cue', 'background-color')).toBe('rgb(239, 229, 202)');
  // retried: the colour eases in from the disabled state
  await expect(page.locator('.btn-save-cue')).toHaveCSS('background-color', 'rgb(244, 207, 93)');
  // the secondary actions are quiet: no mustard
  for (const selector of ['.btn-copy-cue', '.btn-load-cue'])
    expect(await style(page, selector, 'background-color'), selector).toBe('rgba(0, 0, 0, 0)');
});

test('text has at least 4.5:1 on its background, the fields 3:1 to the page', async ({ page }) => {
  await page.goto('/');
  await fillForm(page, { timings: '' });
  await expect(page.getByTestId('timing-warning')).toBeVisible();
  // a saved cue enables the secondary button, so its enabled text is measured
  await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download .cue' }).click()]);
  await expect(page.getByRole('button', { name: 'Restore last cue' })).toBeEnabled();
  // measured once the colours have eased from the disabled state
  await expect(page.locator('.btn-save-cue')).toHaveCSS('background-color', 'rgb(244, 207, 93)');
  await expect(page.locator('.btn-copy-cue')).toHaveCSS('color', 'rgb(244, 237, 219)');
  await expect(page.locator('.btn-load-cue')).toHaveCSS('color', 'rgb(189, 180, 160)');
  const bg = await pageBackground(page);

  const pairs: [string, string, string][] = [
    ['body text', await style(page, 'body', 'color'), bg],
    ['label', await style(page, 'label[for=performer]', 'color'), bg],
    ['counter', await style(page, '[data-testid=cues-counter]', 'color'), bg],
    ['link', await style(page, 'a.feedback', 'color'), bg],
    ['input text', await style(page, '#performer', 'color'), await style(page, '#performer', 'background-color')],
    ['cue text', await style(page, '#cue', 'color'), await style(page, '#cue', 'background-color')],
    [
      'primary button',
      await style(page, '.btn-save-cue', 'color'),
      await style(page, '.btn-save-cue', 'background-color')
    ],
    ['secondary button', await style(page, '.btn-copy-cue', 'color'), bg],
    ['text button', await style(page, '.btn-load-cue', 'color'), bg],
    [
      'warning',
      await style(page, '[data-testid=timing-warning]', 'color'),
      await style(page, '[data-testid=timing-warning]', 'background-color')
    ],
    [
      'warning link',
      await style(page, '[data-testid=timing-warning] a', 'color'),
      await style(page, '[data-testid=timing-warning]', 'background-color')
    ]
  ];
  for (const [name, fg, back] of pairs)
    expect(contrast(fg, back), `${name}: ${fg} on ${back}`).toBeGreaterThanOrEqual(4.5);

  // a field's boundary is its fill: the cream against the page
  for (const selector of ['#performer', '#fileType', '#trackList', '#cue'])
    expect(contrast(await fill(page, selector), bg), selector).toBeGreaterThanOrEqual(3);
});

test('the help page keeps 4.5:1 text on its cream surface', async ({ page }) => {
  await page.goto('/help');
  const surface = await page
    .locator('.table_of_contents')
    .evaluate(el => getComputedStyle(el.parentElement!).backgroundColor);
  expect(surface).toBe('rgb(255, 249, 230)');
  for (const selector of ['h2', '.table_of_contents a'])
    expect(contrast(await style(page, selector, 'color'), surface), selector).toBeGreaterThanOrEqual(4.5);
});

test('borders are hairlines at low opacity, never solid black', async ({ page }) => {
  await page.goto('/');
  for (const selector of ['#performer', '#trackList', '#cue', '.btn-copy-cue', '.btn-load-cue']) {
    const [, , , alpha] = parse(await style(page, selector, 'border-top-color'));
    expect(alpha, selector).toBeLessThan(0.5);
    expect(await style(page, selector, 'border-top-width'), selector).toBe('1px');
  }
});

test('selected text is ink on mustard', async ({ page }) => {
  await page.goto('/');
  for (const selector of ['body', '#cue']) {
    expect(await style(page, selector, 'background-color', '::selection'), selector).toBe('rgb(244, 207, 93)');
    expect(await style(page, selector, 'color', '::selection'), selector).toBe('rgb(28, 26, 23)');
  }
});

// --- A2.3 logo ---------------------------------------------------------------------------------------------------------

for (const path of ['/', '/help']) {
  test(`the logo on ${path} is an SVG with an accessible name, linked to the home page`, async ({ page }) => {
    await page.goto(path);
    const link = page.getByRole('link', { name: 'Cuegenerator', exact: true });
    await expect(link).toHaveAttribute('href', '/');
    const logo = link.getByRole('img', { name: 'Cuegenerator' });
    await expect(logo).toBeVisible();
    expect(await logo.evaluate(el => el.tagName.toLowerCase())).toBe('svg');
    // vector only: no raster image in the header, so it is crisp at any device pixel ratio
    await expect(page.locator('header img')).toHaveCount(0);
    expect(await logo.evaluate(el => el.querySelectorAll('image').length)).toBe(0);
    // in the accent, without the old drop shadow
    expect(await logo.evaluate(el => getComputedStyle(el).color)).toBe('rgb(244, 207, 93)');
    expect(await logo.evaluate(el => getComputedStyle(el).filter)).toBe('none');
  });
}

test('the header has no fixed 217px logo column', async ({ page }) => {
  await page.goto('/');
  expect(await style(page, 'header', 'grid-template-columns')).not.toMatch(/^217px /);
  const logo = await page.locator('header .logo').boundingBox();
  const counter = await page.getByTestId('cues-counter').boundingBox();
  // the counter follows the logo at the column gap, whatever the logo's width
  expect(counter!.x - (logo!.x + logo!.width)).toBeLessThanOrEqual(32);
});

// --- A2.4 buttons --------------------------------------------------------------------------------------------------------

test('the actions are <button type=button> elements with designed hover, active and disabled states', async ({
  page
}) => {
  await page.goto('/');
  await expect(page.locator('input[type=button]')).toHaveCount(0);
  const save = page.getByRole('button', { name: 'Download .cue' });
  const load = page.getByRole('button', { name: 'Restore last cue' });
  const copy = page.getByRole('button', { name: 'Copy' });
  for (const button of [save, copy, load]) {
    expect(await button.evaluate(el => el.tagName)).toBe('BUTTON');
    await expect(button).toHaveAttribute('type', 'button');
  }

  // disabled: no fill, the tertiary text, a not-allowed cursor
  await expect(save).toBeDisabled();
  const disabled = await save.evaluate(el => getComputedStyle(el).backgroundColor);
  expect(disabled).toBe('rgba(0, 0, 0, 0)');
  await expect(save).toHaveCSS('cursor', 'not-allowed');

  await page.getByLabel('Performer:').fill('Kreator');
  await expect(save).toBeEnabled();
  await expect(save).toHaveCSS('background-color', 'rgb(244, 207, 93)');
  await save.hover();
  await expect(save).toHaveCSS('background-color', 'rgb(252, 223, 121)');
  await page.mouse.down();
  await expect(save).toHaveCSS('background-color', 'rgb(230, 188, 63)');
  await expect(save).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, 1)');
  // leave without a click: no download, no save
  await page.mouse.move(0, 0);
  await page.mouse.up();
});

test('the buttons show the focus ring on keyboard focus', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Performer:').fill('Kreator');
  await page.getByRole('button', { name: 'Download .cue' }).focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  const save = page.getByRole('button', { name: 'Download .cue' });
  await expect(save).toBeFocused();
  await expect(save).toHaveCSS('outline-style', 'solid');
  await expect(save).toHaveCSS('outline-color', 'rgb(244, 207, 93)');
  expect(
    contrast(await style(page, '.btn-save-cue', 'outline-color'), await pageBackground(page))
  ).toBeGreaterThanOrEqual(3);
});

// --- A2.5 motion -------------------------------------------------------------------------------------------------------

test('state changes ease with the custom curve, on colour and transform only', async ({ page }) => {
  await page.goto('/');
  for (const selector of ['.btn-save-cue', 'a.feedback']) {
    const properties = (await style(page, selector, 'transition-property')).split(', ');
    for (const property of properties)
      expect(['background-color', 'border-color', 'color', 'transform', 'text-decoration-color']).toContain(property);
    for (const fn of (await style(page, selector, 'transition-timing-function')).split(/,\s*(?![^()]*\))/))
      expect(fn, selector).toBe('cubic-bezier(0.25, 1, 0.5, 1)');
  }
});

test('no motion under prefers-reduced-motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  for (const selector of ['.btn-save-cue', '.btn-copy-cue', '.btn-load-cue', 'a.feedback']) {
    for (const duration of (await style(page, selector, 'transition-duration')).split(', '))
      expect(duration, selector).toBe('0s');
  }
});
