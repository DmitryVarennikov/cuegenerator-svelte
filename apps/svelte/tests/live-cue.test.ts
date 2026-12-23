import { expect, test, type Page, type Request } from './fixtures';

/**
 * The signature moment (PR 4 of the redesign): the cue coloured by core's tokens, each tracklist line and its TRACK
 * block lit together, and the counter rolling up when a save counts.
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

test.beforeEach(async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await stubNetwork(page);
});

const isCounterPost = (request: Request) => request.method() === 'POST' && request.url().endsWith('/api/counter');
const cueBox = (page: Page) => page.locator('#cue');
const cueText = (page: Page) => cueBox(page).evaluate(el => el.textContent ?? '');
const block = (page: Page, track: number) => page.locator(`#cue [data-track="${track}"]`);
const sourceLine = (page: Page, line: number) => page.locator('.backdrop .source-line').nth(line);
const linkedBlocks = (page: Page) => page.locator('#cue .block.linked');
const linkedLines = (page: Page) => page.locator('.backdrop .source-line.linked');

const eightTracks = [
  '01. Bonobo – Kerala 00:00',
  '02. Four Tet – Baby 05:12',
  '03. Floating Points – Ratio 09:47',
  '04. Caribou – Never Come Back 15:30',
  '05. Jon Hopkins – Emerald Rush 23:55',
  '06. Bicep – Glue 29:10',
  '07. Fred again.. – Delilah 34:02',
  '08. Moderat – A New Error 40:45'
].join('\n');

async function fillForm(page: Page, trackList = eightTracks) {
  await page.getByLabel('Performer:').fill('Various');
  await page.getByLabel('Title:').fill('Live at Glastonbury');
  await page.getByLabel('File name:').fill('mix.mp3');
  await page.getByLabel('Tracklist:').fill(trackList);
  // nothing has the caret: only the pointer lights a track
  await page.getByLabel('Performer:').focus();
}

async function box(page: Page, selector: string) {
  const b = await page.locator(selector).first().boundingBox();
  if (!b) throw new Error(`${selector} has no box`);
  return b;
}

/** Moves the pointer onto a tracklist line, by its backdrop box (the textarea is on top of it, and gets the pointer). */
async function hoverSourceLine(page: Page, line: number, row = 0) {
  const b = await sourceLine(page, line).boundingBox();
  if (!b) throw new Error(`line ${line} has no box`);
  const rowHeight = await sourceLine(page, line).evaluate(el => parseFloat(getComputedStyle(el).lineHeight));
  await page.mouse.move(b.x + 40, b.y + rowHeight * row + rowHeight / 2);
}

/**
 * Moves the pointer onto a tracklist line the field has not seen it over yet, by two moves over the line, as a hand
 * does: the first pointer event a box gets, with no place to compare it with, is not taken as a move (it may be the
 * browser's own, after a scroll under a still pointer)
 */
async function moveOntoSourceLine(page: Page, line: number) {
  await hoverSourceLine(page, line);
  const b = await sourceLine(page, line).boundingBox();
  if (!b) throw new Error(`line ${line} has no box`);
  await page.mouse.move(b.x + 48, b.y + b.height / 2);
}

// --- colour helpers: computed rgb()/rgba() strings, WCAG 2.x contrast ------------------------------------------------

type Rgba = [number, number, number, number];
const parse = (color: string): Rgba => {
  const [r, g, b, a = 1] = (color.match(/[\d.]+/g) ?? []).map(Number);
  return [r, g, b, a];
};
const over = (color: string, backdrop: string): string => {
  const [r, g, b, a] = parse(color);
  const [br, bg, bb] = parse(backdrop);
  return `rgb(${r * a + br * (1 - a)}, ${g * a + bg * (1 - a)}, ${b * a + bb * (1 - a)})`;
};
const luminance = (color: string) => {
  const channel = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const [r, g, b] = parse(color);
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
};
const contrast = (fg: string, bg: string) => {
  const [hi, lo] = [luminance(fg), luminance(bg)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const colorOf = (page: Page, selector: string, property = 'color') =>
  page
    .locator(selector)
    .first()
    .evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), property);

// --- A4.1 the cue, coloured -------------------------------------------------------------------------------------------

test('the cue is coloured by its tokens: keywords dimmed, values in ink, times in amber, all 4.5:1 or more', async ({
  page
}) => {
  await page.goto('/');
  await fillForm(page);
  const surface = await colorOf(page, '#cue', 'background-color');
  expect(surface).toBe('rgb(239, 229, 202)');
  const keyword = await colorOf(page, '#cue .tok-keyword');
  const value = await colorOf(page, '#cue .tok-string');
  const time = await colorOf(page, '#cue .tok-time');
  expect(await page.locator('#cue .tok-keyword').first().textContent()).toBe('PERFORMER');
  expect(await page.locator('#cue .tok-string').first().textContent()).toBe('"Various"');
  expect(await page.locator('#cue .tok-time').first().textContent()).toBe('00:00:00');
  expect({ keyword, value, time }).toEqual({
    keyword: 'rgb(101, 92, 77)',
    value: 'rgb(42, 38, 32)',
    time: 'rgb(125, 82, 0)'
  });
  // keywords step back from the values they introduce
  expect(contrast(keyword, surface)).toBeLessThan(contrast(value, surface));

  // and every one of them reads on the surface, and on the tint of a lit block
  await block(page, 0).hover();
  await expect(block(page, 0)).toHaveClass(/linked/);
  await expect(block(page, 0)).toHaveCSS('background-color', 'rgba(244, 207, 93, 0.35)');
  const lit = over(await colorOf(page, '#cue .block.linked', 'background-color'), surface);
  for (const [name, color] of Object.entries({ keyword, value, time })) {
    expect(contrast(color, surface), `${name} on the cue`).toBeGreaterThanOrEqual(4.5);
    expect(contrast(color, lit), `${name} on a lit block`).toBeGreaterThanOrEqual(4.5);
  }
});

test('Ctrl/Cmd+A in the cue selects the cue only, and copying it gives exactly the cue, as Copy does', async ({
  page
}) => {
  await page.goto('/');
  await fillForm(page);
  await page.getByRole('button', { name: 'Copy', exact: true }).click();
  await expect(page.getByTestId('copy-status')).toHaveText('Copied');
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toBe(await cueText(page));
  expect(copied).toMatch(/^PERFORMER "Various"\nTITLE "Live at Glastonbury"\n[\s\S]*INDEX 01 40:45:00\n$/);
  await page.evaluate(() => navigator.clipboard.writeText(''));

  await cueBox(page).focus();
  await page.keyboard.press('ControlOrMeta+A');
  // the selection is the cue's text, nothing of the page around it
  const selected = await page.evaluate(() => {
    const selection = window.getSelection()!;
    const cue = document.getElementById('cue')!;
    return {
      inside: cue.contains(selection.anchorNode) && cue.contains(selection.focusNode),
      text: selection.getRangeAt(0).toString()
    };
  });
  expect(selected).toEqual({ inside: true, text: copied });
  await page.keyboard.press('ControlOrMeta+C');
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(copied);
});

test('Ctrl/Cmd+A selects the cue on a layout whose A key types another letter (Cyrillic, Greek)', async ({ page }) => {
  await page.goto('/');
  await fillForm(page);
  const cue = await cueText(page);
  await cueBox(page).focus();
  // the A key of a Russian layout: `key` is the letter it types, `code` the key's place
  const press = (key: string) =>
    cueBox(page).evaluate((el, key) => {
      window.getSelection()!.removeAllRanges();
      const event = new KeyboardEvent('keydown', { key, code: 'KeyA', ctrlKey: true, bubbles: true, cancelable: true });
      el.dispatchEvent(event);
      const selection = window.getSelection()!;
      return {
        prevented: event.defaultPrevented,
        text: selection.rangeCount ? selection.getRangeAt(0).toString() : ''
      };
    }, key);
  expect(await press('ф')).toEqual({ prevented: true, text: cue });
  expect(await press('α')).toEqual({ prevented: true, text: cue });
  // a Latin letter on that key (AZERTY's A key types q) is that letter's shortcut, left to the browser
  expect(await press('q')).toEqual({ prevented: false, text: '' });
});

test('copying part of the cue, across lines and blocks, gives exactly that part of the cue', async ({ page }) => {
  await page.goto('/');
  await fillForm(page);
  const cue = await cueText(page);
  await cueBox(page).focus();
  // from the start of the FILE line to the middle of track 2's TITLE line, as a drag would select it
  await page.evaluate(() => {
    const lines = [...document.querySelectorAll('#cue .line')];
    const start = lines[2].querySelector('.tok-keyword')!.firstChild!;
    const end = lines[9].querySelector('.tok-string')!.firstChild!;
    window.getSelection()!.setBaseAndExtent(start, 0, end, 3);
  });
  await page.keyboard.press('ControlOrMeta+C');
  const from = cue.indexOf('FILE "mix.mp3"');
  const expected = cue.slice(from, cue.indexOf('TITLE "Baby"') + 'TITLE "Ba'.length);
  expect(expected).toMatch(
    /^FILE "mix.mp3" MP3\n {2}TRACK 01 AUDIO\n[\s\S]*\n {2}TRACK 02 AUDIO\n[\s\S]*\n {4}TITLE "Ba$/
  );
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(expected);
});

test('the browser’s own text of a selection in the cue is the cue’s, with no line added for the elements', async ({
  page
}) => {
  // the text, not the motion: the caret's track scrolls the cue to its block, and boxes measured while that smooth
  // scroll is under way would start the drag on another line
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await fillForm(page);
  const cue = await cueText(page);
  // what a selection drag, the primary selection (middle-click paste) and a selection past the cue's edge take: the
  // browser's text of the layout, not the nodes' (Playwright can't start a selection drag in Chromium, so this is the
  // Selection.toString() the drag would carry)
  const selectionText = () => page.evaluate(() => window.getSelection()!.toString());
  expect(await cueBox(page).evaluate(el => (el as HTMLElement).innerText)).toBe(cue);

  // the whole cue (Ctrl/Cmd+A), its final newline included
  await cueBox(page).focus();
  await page.keyboard.press('ControlOrMeta+A');
  expect(await selectionText()).toBe(cue);

  // a range across two blocks, by the mouse: from the start of track 1's TITLE line into track 2's TITLE
  await page.mouse.click(5, 5);
  const from = await block(page, 0).locator('.line').nth(2).boundingBox();
  const to = await block(page, 1).locator('.line').nth(2).locator('.tok-string').boundingBox();
  await page.mouse.move(from!.x + 1, from!.y + from!.height / 2);
  await page.mouse.down();
  await page.mouse.move(to!.x + to!.width / 2, to!.y + to!.height / 2, { steps: 5 });
  await page.mouse.up();
  const selected = await selectionText();
  const start = cue.indexOf('    TITLE "Kerala"');
  expect(selected).toMatch(/^ {4}TITLE "Kerala"\n {4}INDEX 01 00:00:00\n {2}TRACK 02 AUDIO\n[\s\S]* {4}TITLE "Ba/);
  expect(selected).toBe(cue.slice(start, start + selected.length));
});

test('the cue is a focusable region named "Cue", read as plain text', async ({ page }) => {
  await page.goto('/');
  await fillForm(page);
  const region = page.getByRole('region', { name: 'Cue' });
  await expect(region).toHaveAttribute('id', 'cue');
  await expect(region).toHaveAttribute('tabindex', '0');
  // nothing inside has a role or a name of its own: only text
  await expect(page.locator('#cue [role], #cue [aria-label], #cue [aria-hidden], #cue [tabindex]')).toHaveCount(0);
  const snapshot = await region.ariaSnapshot();
  expect(snapshot).toContain('region "Cue"');
  expect(snapshot).toContain('TRACK 03 AUDIO');
  // it is output: not editable
  expect(await region.evaluate(el => (el as HTMLElement).isContentEditable)).toBe(false);
});

test('a tracklist line with markup in it shows as text, and adds no element', async ({ page }) => {
  const dialogs: string[] = [];
  page.on('dialog', dialog => {
    dialogs.push(dialog.message());
    void dialog.dismiss();
  });
  await page.goto('/');
  const evil = '<img src=x onerror=alert(1)>';
  await fillForm(page, `01. ${evil} 00:00\n02. <b>Bold</b> &amp; "quotes" 03:00`);
  const cue = await cueText(page);
  expect(cue).toContain(`TITLE "${evil}"`);
  expect(cue).toContain('<b>Bold</b> &amp;');
  // literally, as the user typed it: no element, in the cue or in the tracklist's backdrop
  await expect(page.locator('#cue img, #cue b, .backdrop img, .backdrop b')).toHaveCount(0);
  await expect(page.locator('img')).toHaveCount(0);
  expect(await sourceLine(page, 0).textContent()).toBe(`01. ${evil} 00:00`);
  await block(page, 0).hover();
  await page.waitForTimeout(300);
  expect(dialogs).toEqual([]);
});

// --- A4.2 a tracklist line and its TRACK block, lit together ---------------------------------------------------------

const sixtyTracks = Array.from(
  { length: 60 },
  (_, i) => `${String(i + 1).padStart(2, '0')}. Artist ${i + 1} – Track ${i + 1} ${String(i * 3).padStart(2, '0')}:00`
).join('\n');

test('hovering a tracklist line lights its line and its TRACK block, scrolled into view; leaving clears both', async ({
  page
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await fillForm(page);
  await hoverSourceLine(page, 2);
  await expect(block(page, 2)).toHaveClass(/linked/);
  await expect(linkedBlocks(page)).toHaveCount(1);
  await expect(sourceLine(page, 2)).toHaveClass(/linked/);
  await expect(linkedLines(page)).toHaveCount(1);
  // the block is track 3's
  expect(await block(page, 2).textContent()).toMatch(/^ {2}TRACK 03 AUDIO\n[\s\S]*TITLE "Ratio"/);

  await page.mouse.move(5, 5);
  await expect(linkedBlocks(page)).toHaveCount(0);
  await expect(linkedLines(page)).toHaveCount(0);

  // a long list: the block of a line near its end is out of the cue's view until that line is hovered
  await fillForm(page, sixtyTracks);
  await expect(block(page, 49)).not.toBeInViewport();
  await page.getByLabel('Tracklist:').evaluate(el => (el.scrollTop = el.scrollHeight));
  await hoverSourceLine(page, 49);
  await expect(block(page, 49)).toHaveClass(/linked/);
  await expect(block(page, 49)).toBeInViewport({ ratio: 1 });
  // the cue box scrolled, not the page
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test('hovering a TRACK block lights its tracklist line, behind the text of that line, a wrapped one too', async ({
  page
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  const long = `03. Floating Points – ${'A very long title that wraps in the box '.repeat(3)}09:47`;
  // a blank line, then a line that wraps over several rows
  await fillForm(
    page,
    ['01. Bonobo – Kerala 00:00', '', '02. Four Tet – Baby 05:12', long, '04. Caribou 15:30'].join('\n')
  );

  const rowHeight = await sourceLine(page, 0).evaluate(el => parseFloat(getComputedStyle(el).lineHeight));
  const rows = async (line: number) =>
    Math.round(((await sourceLine(page, line).boundingBox())!.height / rowHeight) * 100) / 100;
  expect(await rows(3)).toBeGreaterThanOrEqual(2);
  expect(await rows(1)).toBe(1);

  for (const [track, line] of [
    [0, 0],
    [1, 2],
    [2, 3],
    [3, 4]
  ]) {
    await block(page, track).hover();
    await expect(sourceLine(page, line)).toHaveClass(/linked/);
    await expect(linkedLines(page)).toHaveCount(1);
    await expect(block(page, track)).toHaveClass(/linked/);
  }

  // each backdrop line sits behind its text: a click in the middle of any of its rows puts the caret on that line
  const textarea = page.getByLabel('Tracklist:');
  for (const [line, row] of [
    [0, 0],
    [1, 0],
    [2, 0],
    [3, 0],
    [3, 1],
    [3, (await rows(3)) - 1],
    [4, 0]
  ]) {
    await hoverSourceLine(page, line, row);
    await page.mouse.down();
    await page.mouse.up();
    const caretLine = await textarea.evaluate(
      el =>
        (el as HTMLTextAreaElement).value.slice(0, (el as HTMLTextAreaElement).selectionStart).split('\n').length - 1
    );
    expect(caretLine, `line ${line}, row ${row}`).toBe(line);
  }
  // and the backdrop spans the textarea's box: same left edge, same top
  const ta = await textarea.boundingBox();
  const backdrop = await box(page, '.backdrop');
  expect(backdrop.x).toBe(ta!.x);
  expect(backdrop.y).toBe(ta!.y);
});

test('a blank tracklist line lights nothing', async ({ page }) => {
  await page.goto('/');
  await fillForm(page, '01. Bonobo – Kerala 00:00\n\n02. Four Tet – Baby 05:12');
  await hoverSourceLine(page, 0);
  await expect(linkedBlocks(page)).toHaveCount(1);
  await hoverSourceLine(page, 1);
  await expect(linkedBlocks(page)).toHaveCount(0);
  await expect(linkedLines(page)).toHaveCount(0);
});

test('hovering a TRACK block scrolls the tracklist to its line when that line is out of view', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await fillForm(page, sixtyTracks);
  const textarea = page.getByLabel('Tracklist:');
  // the tracklist at its top, the cue at its bottom: track 59's line is out of the tracklist's view
  await textarea.evaluate(el => (el.scrollTop = 0));
  await cueBox(page).evaluate(el => (el.scrollTop = el.scrollHeight));
  await block(page, 58).hover();
  await expect(sourceLine(page, 58)).toHaveClass(/linked/);
  // the line is inside the textarea's box, and the backdrop scrolled with the text
  await expect(async () => {
    const t = (await textarea.boundingBox())!;
    const l = (await sourceLine(page, 58).boundingBox())!;
    expect(l.y).toBeGreaterThanOrEqual(t.y);
    expect(l.y + l.height).toBeLessThanOrEqual(t.y + t.height);
    const [scrollTop, backdropTop] = await page.evaluate(() => [
      document.getElementById('trackList')!.scrollTop,
      document.querySelector('.backdrop')!.scrollTop
    ]);
    expect(scrollTop).toBeGreaterThan(0);
    expect(backdropTop).toBe(scrollTop);
  }).toPass();
});

test('the caret in the tracklist lights its track, for keyboard users; a blank line or leaving the field clears it', async ({
  page
}) => {
  await page.goto('/');
  await fillForm(page, '01. Bonobo – Kerala 00:00\n\n02. Four Tet – Baby 05:12\n03. Floating Points – Ratio 09:47');
  const textarea = page.getByLabel('Tracklist:');
  await textarea.focus();
  await textarea.evaluate(el => (el as HTMLTextAreaElement).setSelectionRange(0, 0));
  await page.keyboard.press('ArrowRight');
  await expect(block(page, 0)).toHaveClass(/linked/);
  await expect(sourceLine(page, 0)).toHaveClass(/linked/);
  await page.keyboard.press('ArrowDown');
  await expect(linkedBlocks(page)).toHaveCount(0);
  await page.keyboard.press('ArrowDown');
  await expect(block(page, 1)).toHaveClass(/linked/);
  await expect(sourceLine(page, 2)).toHaveClass(/linked/);
  // typing a new line moves it too
  await page.keyboard.press('End');
  await page.keyboard.type('\n04. New track 12:00');
  await expect(block(page, 2)).toHaveClass(/linked/);
  await expect(block(page, 2)).toContainText('TITLE "New track"');
  await expect(sourceLine(page, 3)).toHaveClass(/linked/);
  // the focus ring is still drawn around the field
  await expect(textarea).toHaveCSS('outline-style', 'solid');

  await page.keyboard.press('Tab');
  await expect(linkedBlocks(page)).toHaveCount(0);
  await expect(linkedLines(page)).toHaveCount(0);
});

test('a held arrow key moves the lit track with the caret, and scrolls the cue, before the key is released', async ({
  page
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await fillForm(page, sixtyTracks);
  const textarea = page.getByLabel('Tracklist:');
  await textarea.focus();
  await textarea.evaluate(el => (el as HTMLTextAreaElement).setSelectionRange(0, 0));
  await expect(block(page, 0)).toHaveClass(/linked/);
  await expect(block(page, 0)).toBeInViewport({ ratio: 1 });
  await expect(block(page, 40)).not.toBeInViewport();

  // the key held down: keydown repeats, no keyup
  for (let line = 1; line <= 3; line++) {
    await page.keyboard.down('ArrowDown');
    await expect(block(page, line)).toHaveClass(/linked/);
    await expect(sourceLine(page, line)).toHaveClass(/linked/);
  }
  for (let i = 0; i < 37; i++) await page.keyboard.down('ArrowDown');
  await expect(block(page, 40)).toHaveClass(/linked/);
  await expect(linkedBlocks(page)).toHaveCount(1);
  await expect(block(page, 40)).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await page.keyboard.up('ArrowDown');
  await expect(block(page, 40)).toHaveClass(/linked/);
});

test('a selection made with Shift+arrows lights the track of the caret’s line, not of where it started', async ({
  page
}) => {
  await page.goto('/');
  await fillForm(page);
  const textarea = page.getByLabel('Tracklist:');
  await textarea.focus();
  await textarea.evaluate(el => (el as HTMLTextAreaElement).setSelectionRange(0, 0));
  await expect(block(page, 0)).toHaveClass(/linked/);
  for (let i = 0; i < 3; i++) await page.keyboard.press('Shift+ArrowDown');
  // a forward selection from line 1 to line 4: the caret is on line 4
  expect(await textarea.evaluate(el => (el as HTMLTextAreaElement).selectionStart)).toBe(0);
  await expect(block(page, 3)).toHaveClass(/linked/);
  await expect(sourceLine(page, 3)).toHaveClass(/linked/);
  await expect(linkedBlocks(page)).toHaveCount(1);
  // a backward selection, from line 6 up to line 4: the caret is on line 4, where it started is line 6
  await textarea.evaluate(el => {
    const ta = el as HTMLTextAreaElement;
    const at = ta.value.indexOf('06.');
    ta.setSelectionRange(at, at);
  });
  await expect(block(page, 5)).toHaveClass(/linked/);
  for (let i = 0; i < 2; i++) await page.keyboard.press('Shift+ArrowUp');
  expect(await textarea.evaluate(el => (el as HTMLTextAreaElement).selectionDirection)).toBe('backward');
  await expect(block(page, 3)).toHaveClass(/linked/);
  await expect(sourceLine(page, 3)).toHaveClass(/linked/);
  await expect(linkedBlocks(page)).toHaveCount(1);
});

test('a click or a drag moves the lit track with the caret in a browser that sends no selectionchange', async ({
  page
}) => {
  // such a browser: no listener ever gets selectionchange (stopped before the document, at the window)
  await page.addInitScript(() =>
    window.addEventListener('selectionchange', event => event.stopImmediatePropagation(), true)
  );
  await page.goto('/');
  await fillForm(page);
  const textarea = page.getByLabel('Tracklist:');
  // the caret on line 1 as the field takes focus (a later move of it sends nothing)
  await textarea.evaluate(el => (el as HTMLTextAreaElement).setSelectionRange(0, 0));
  await textarea.focus();
  await expect(block(page, 0)).toHaveClass(/linked/);

  // a click on line 6, then the pointer leaves the field: the caret's track is lit, not the one lit before
  await hoverSourceLine(page, 5);
  await page.mouse.down();
  await page.mouse.up();
  await page.mouse.move(5, 5);
  await expect(block(page, 5)).toHaveClass(/linked/);
  await expect(sourceLine(page, 5)).toHaveClass(/linked/);
  await expect(linkedBlocks(page)).toHaveCount(1);

  // a drag from line 2 down to line 4: the caret, at the drag's end, is on line 4
  await hoverSourceLine(page, 1);
  await page.mouse.down();
  await hoverSourceLine(page, 3);
  await page.mouse.up();
  await page.mouse.move(5, 5);
  expect(await textarea.evaluate(el => (el as HTMLTextAreaElement).selectionStart)).toBeGreaterThan(0);
  await expect(block(page, 3)).toHaveClass(/linked/);
  await expect(sourceLine(page, 3)).toHaveClass(/linked/);
  await expect(linkedBlocks(page)).toHaveCount(1);
});

test('an edit that puts another track at the lit track’s index scrolls the cue to that track’s block', async ({
  page
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await fillForm(page, sixtyTracks);
  const textarea = page.getByLabel('Tracklist:');
  await textarea.focus();
  // the caret on track 41: its block is lit and scrolled into view
  await textarea.evaluate(el => {
    const ta = el as HTMLTextAreaElement;
    const at = ta.value.indexOf('41. ');
    ta.setSelectionRange(at, at);
  });
  await expect(block(page, 40)).toHaveClass(/linked/);
  await expect(block(page, 40)).toBeInViewport({ ratio: 1 });
  // the user scrolls the cue back to its top: the block is out of view
  await expect.poll(() => cueBox(page).evaluate(el => ((el.scrollTop = 0), el.scrollTop))).toBe(0);
  await expect(block(page, 40)).not.toBeInViewport();

  // one edit cuts the first track's line and leaves the caret on track 42's line, now the 41st track: the same index
  // as before, another track
  await textarea.evaluate(el => {
    const ta = el as HTMLTextAreaElement;
    ta.value = ta.value.slice(ta.value.indexOf('\n') + 1);
    const at = ta.value.indexOf('42. ');
    ta.setSelectionRange(at, at);
    ta.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'deleteByCut' }));
  });
  await expect(block(page, 40)).toContainText('TITLE "Track 42"');
  await expect(block(page, 40)).toHaveClass(/linked/);
  await expect(linkedBlocks(page)).toHaveCount(1);
  await expect(block(page, 40)).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test('typing hands the light to the caret, from a line or a block the pointer was left on', async ({ page }) => {
  await page.goto('/');
  await fillForm(page);
  // a click on line 3, the pointer left there: then Enter and a new track
  await hoverSourceLine(page, 2);
  await page.mouse.down();
  await page.mouse.up();
  await expect(block(page, 2)).toHaveClass(/linked/);
  await page.keyboard.press('End');
  await page.keyboard.type('\nNewcomer – Fresh 12:00');
  // the new line, under the caret, is lit: not the line under the still pointer
  await expect(block(page, 3)).toContainText('TITLE "Fresh"');
  await expect(block(page, 3)).toHaveClass(/linked/);
  await expect(linkedBlocks(page)).toHaveCount(1);
  await expect(sourceLine(page, 3)).toHaveClass(/linked/);
  await expect(linkedLines(page)).toHaveCount(1);
  // until the pointer moves again
  await hoverSourceLine(page, 0);
  await expect(block(page, 0)).toHaveClass(/linked/);
  await expect(linkedBlocks(page)).toHaveCount(1);

  // the pointer left on a TRACK block, typing in the tracklist: the caret's track is lit, not the block's
  await page.getByLabel('Tracklist:').evaluate(el => {
    const ta = el as HTMLTextAreaElement;
    const at = ta.value.indexOf('Ratio') + 'Ratio'.length;
    ta.setSelectionRange(at, at);
  });
  await block(page, 6).hover();
  await expect(block(page, 6)).toHaveClass(/linked/);
  await page.keyboard.type('!');
  await expect(block(page, 2)).toContainText('TITLE "Ratio!"');
  await expect(block(page, 2)).toHaveClass(/linked/);
  await expect(linkedBlocks(page)).toHaveCount(1);
  await expect(sourceLine(page, 2)).toHaveClass(/linked/);
});

/** The index of the element among `selector`'s whose box spans the height `y`, or -1. */
const indexAtY = (page: Page, selector: string, y: number) =>
  page.evaluate(
    ([selector, y]) =>
      [...document.querySelectorAll(selector)].findIndex(el => {
        const { top, bottom } = el.getBoundingClientRect();
        return y >= top && y < bottom;
      }),
    [selector, y] as const
  );
/** What is lit: the index of the linked tracklist line and the track of the linked block (-1 for none). */
const lit = (page: Page) =>
  page.evaluate(() => ({
    line: [...document.querySelectorAll('.backdrop .source-line')].findIndex(el => el.classList.contains('linked')),
    track: Number(document.querySelector<HTMLElement>('#cue .block.linked')?.dataset.track ?? -1)
  }));

test('a scroll under a still pointer lights the line, or the block, that comes under it', async ({ page }) => {
  // what is lit, not the motion: each line lit scrolls the cue to its block, and a smooth scroll still under way would
  // undo the test's own reset of the cue's scroll below
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await fillForm(page, sixtyTracks);
  const textarea = page.getByLabel('Tracklist:');
  await textarea.evaluate(el => (el.scrollTop = 0));
  await expect.poll(() => page.locator('.backdrop').evaluate(el => el.scrollTop)).toBe(0);

  // the wheel over the tracklist: the pointer stays, the lines move under it
  await hoverSourceLine(page, 1);
  await expect(sourceLine(page, 1)).toHaveClass(/linked/);
  const listY = (await sourceLine(page, 1).boundingBox())!.y + 5;
  await page.mouse.wheel(0, 240);
  await expect
    .poll(async () => {
      const under = await indexAtY(page, '.backdrop .source-line', listY);
      const now = await lit(page);
      return under > 1 && now.line === under && now.track === under;
    })
    .toBe(true);

  // and over the cue
  await cueBox(page).evaluate(el => (el.scrollTop = 0));
  await expect.poll(() => cueBox(page).evaluate(el => el.scrollTop)).toBe(0);
  await block(page, 1).hover();
  await expect(block(page, 1)).toHaveClass(/linked/);
  const cueY = (await block(page, 1).boundingBox())!.y + 5;
  await page.mouse.wheel(0, 400);
  await expect
    .poll(async () => {
      const under = await indexAtY(page, '#cue .block', cueY);
      const track = await page
        .locator('#cue .block')
        .nth(Math.max(under, 0))
        .evaluate(el => Number((el as HTMLElement).dataset.track ?? -1));
      const now = await lit(page);
      return under >= 0 && track > 1 && now.track === track && now.line === track;
    })
    .toBe(true);
});

test('the cue stays where the user scrolled it when a hover over it ends', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await fillForm(page, sixtyTracks);
  // the caret on the first line lights track 1, and scrolls the cue to it
  const textarea = page.getByLabel('Tracklist:');
  await textarea.focus();
  await textarea.evaluate(el => (el as HTMLTextAreaElement).setSelectionRange(0, 0));
  await page.keyboard.press('ArrowRight');
  await expect(block(page, 0)).toHaveClass(/linked/);
  await expect(block(page, 0)).toBeInViewport({ ratio: 1 });
  await expect(block(page, 59)).not.toBeInViewport();

  // hovering the cue, the user scrolls it down to read on, track 60's block in view
  await block(page, 1).hover();
  const scrolled = await cueBox(page).evaluate(el => (el.scrollTop = el.scrollHeight - el.clientHeight));
  await expect.poll(() => cueBox(page).evaluate(el => el.scrollTop)).toBe(scrolled);
  // the pointer leaves: the caret's track is lit again, and the cue stays put
  await page.mouse.move(5, 5);
  await expect(block(page, 0)).toHaveClass(/linked/);
  await page.waitForTimeout(600);
  expect(await cueBox(page).evaluate(el => el.scrollTop)).toBe(scrolled);
  await expect(block(page, 59)).toBeInViewport();
});

/**
 * A box's scrollTop (the cue's by default) once it has stayed put for ten frames, and at least `quietMs`: no scroll
 * under way, and (without scrollend) past the quiet spell that ends a reveal (REVEAL_QUIET_MS, 150 ms).
 */
const settledScrollTop = (page: Page, selector = '#cue', quietMs = 0) =>
  page.locator(selector).evaluate(
    (el, quietMs) =>
      new Promise<number>(resolve => {
        let last = el.scrollTop;
        let still = 0;
        let since = performance.now();
        const tick = () => {
          if (el.scrollTop !== last) [last, still, since] = [el.scrollTop, 0, performance.now()];
          else if (++still >= 10 && performance.now() - since >= quietMs) return resolve(last);
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
    quietMs
  );
/** The tracklist's scrollTop once it has stayed put (see settledScrollTop). */
const settledListScrollTop = (page: Page, quietMs = 0) => settledScrollTop(page, '#trackList', quietMs);
/** A browser without `scrollend` (Safari before 26.2): no handler property, and no event reaches an element. */
const withoutScrollEnd = (page: Page) =>
  page.addInitScript(() => {
    for (const target of [window, Window.prototype, Document.prototype, HTMLElement.prototype, SVGElement.prototype])
      Reflect.deleteProperty(target, 'onscrollend');
    window.addEventListener('scrollend', event => event.stopImmediatePropagation(), true);
  });
const scrollEndModes = [
  { name: 'with scrollend', quietMs: 0, setUp: async () => undefined },
  // the reveal then ends at its target, or once the box has had no scroll event for 150 ms: wait past that
  { name: 'without scrollend', quietMs: 300, setUp: withoutScrollEnd }
] as const;
/** The tracklist lines wholly in its view at its scrollTop, and the scrollTop at its bottom. */
const inListView = (page: Page) =>
  page.locator('#trackList').evaluate(el => {
    const style = getComputedStyle(el);
    const top = el.scrollTop + parseFloat(style.paddingTop);
    const bottom = el.scrollTop + el.clientHeight - parseFloat(style.paddingBottom);
    const lines = [...document.querySelectorAll<HTMLElement>('.backdrop .source-line')]
      .map((line, i) => ({ i, top: line.offsetTop, bottom: line.offsetTop + line.offsetHeight }))
      .filter(line => line.top >= top && line.bottom <= bottom)
      .map(line => line.i);
    return { lines, maxScrollTop: el.scrollHeight - el.clientHeight };
  });
/**
 * Lights tracks one after another, as quick as the page can take them: each by the pointer onto its tracklist line
 * (`from: 'list'`, which scrolls the cue) or onto its TRACK block (`from: 'cue'`, which scrolls the tracklist), the
 * page left only to update between them (no frame: the box's scroll for one has not moved it yet at the next).
 */
const lightInTurn = (page: Page, from: 'list' | 'cue', tracks: number[]) =>
  page.evaluate(
    async ([from, tracks]) => {
      for (const track of tracks) {
        if (from === 'cue') {
          const block = document.querySelector(`#cue [data-track="${track}"]`)!;
          block.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }));
        } else {
          const { top, bottom, left } = document
            .querySelectorAll('.backdrop .source-line')
            [track].getBoundingClientRect();
          const textarea = document.getElementById('trackList')!;
          textarea.dispatchEvent(
            new PointerEvent('pointermove', { bubbles: true, clientX: left + 40, clientY: (top + bottom) / 2 })
          );
        }
        await new Promise(resolve => setTimeout(resolve, 0));
      }
    },
    [from, tracks] as const
  );
/** Puts the caret of the tracklist (focused) at the start of `line`. */
const caretToLine = (page: Page, line: number) =>
  page.getByLabel('Tracklist:').evaluate((el, line) => {
    const ta = el as HTMLTextAreaElement;
    const at = line === 0 ? 0 : ta.value.split('\n').slice(0, line).join('\n').length + 1;
    ta.setSelectionRange(at, at);
  }, line);
/** The scrollTop at which the cue shows a track's block at the top of its view (below its padding). */
const scrollTopShowing = (page: Page, track: number) =>
  cueBox(page).evaluate(
    (el, track) =>
      el.querySelector<HTMLElement>(`[data-track="${track}"]`)!.offsetTop - parseFloat(getComputedStyle(el).paddingTop),
    track
  );
/** The tracks whose blocks are wholly in the cue's view at its scrollTop, and the scrollTop at its bottom. */
const inCueView = (page: Page) =>
  cueBox(page).evaluate(el => {
    const style = getComputedStyle(el);
    const top = el.scrollTop + parseFloat(style.paddingTop);
    const bottom = el.scrollTop + el.clientHeight - parseFloat(style.paddingBottom);
    const tracks = [...el.querySelectorAll<HTMLElement>('.block[data-track]')]
      .filter(b => b.offsetTop >= top && b.offsetTop + b.offsetHeight <= bottom)
      .map(b => Number(b.dataset.track));
    return { tracks, maxScrollTop: el.scrollHeight - el.clientHeight };
  });

/** Fills in sixty tracks, the cue at its top and still, nothing lit. */
async function sixtyTracksAtTop(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await fillForm(page, sixtyTracks);
  await settledScrollTop(page);
  await cueBox(page).evaluate(el => (el.scrollTop = 0));
  await expect(linkedBlocks(page)).toHaveCount(0);
}

test('a wheel over the cue ends its reveal scroll: a track then lit in view where the user left it scrolls nothing', async ({
  page
}) => {
  await sixtyTracksAtTop(page);
  // the pointer at the top of the cue, over its header (FILE, PERFORMER, TITLE), no track's block: it lights nothing
  const cue = await box(page, '#cue');
  await page.mouse.move(cue.x + cue.width / 2, cue.y + 10);
  await expect(linkedBlocks(page)).toHaveCount(0);
  // the caret, at the end, lights track 60: the cue sets off on its smooth scroll down to it, and on the way the user's
  // wheel takes over
  await page.getByLabel('Tracklist:').focus();
  await page.mouse.wheel(0, -40);
  await expect(block(page, 59)).toHaveClass(/linked/);
  const left = await settledScrollTop(page);
  await page.mouse.move(5, 5);
  const { tracks, maxScrollTop } = await inCueView(page);
  // the scroll was cut short, so the block lit next is in view where the user left the cue, not at track 60
  expect(left).toBeLessThan(maxScrollTop - cue.height);
  const track = tracks[0];
  expect(track).toBeLessThan(50);

  await caretToLine(page, track);
  await expect(block(page, track)).toHaveClass(/linked/);
  expect(await settledScrollTop(page)).toBe(left);
});

for (const mode of scrollEndModes) {
  test(`${mode.name}, a scroll the cue hears no input for, short of where a reveal was going, ends the reveal there`, async ({
    page
  }) => {
    await mode.setUp(page);
    await sixtyTracksAtTop(page);
    // the caret, at the end, lights track 60: the cue sets off on its smooth scroll down to it
    await page.getByLabel('Tracklist:').focus();
    await expect(block(page, 59)).toHaveClass(/linked/);
    // on the way, a script (or find in page) puts the cue further down, short of track 60
    const from = await cueBox(page).evaluate(el => {
      const from = el.scrollTop;
      el.scrollTop = 2000;
      return from;
    });
    expect(from).toBeLessThan(2000);
    const left = await settledScrollTop(page, '#cue', mode.quietMs);
    const track = (await inCueView(page)).tracks[0];
    expect(track).toBeLessThan(50);

    // a track in view there, lit by the caret, scrolls nothing
    await caretToLine(page, track);
    await expect(block(page, track)).toHaveClass(/linked/);
    expect(await settledScrollTop(page)).toBe(left);
  });

  test(`${mode.name}, reveals in quick succession end where the last one asks`, async ({ page }) => {
    await mode.setUp(page);
    await sixtyTracksAtTop(page);
    const textarea = page.getByLabel('Tracklist:');
    await textarea.focus();
    await caretToLine(page, 0);
    await expect(block(page, 0)).toHaveClass(/linked/);
    await settledScrollTop(page);

    // down to track 60, then back up to track 51 while the cue is still on its way: then track 2, in view where the cue
    // is at that moment but not where it is going
    await caretToLine(page, 59);
    await expect(block(page, 59)).toHaveClass(/linked/);
    await caretToLine(page, 50);
    await expect(block(page, 50)).toHaveClass(/linked/);
    await caretToLine(page, 1);
    await expect(block(page, 1)).toHaveClass(/linked/);
    expect(Math.abs((await settledScrollTop(page)) - (await scrollTopShowing(page, 1)))).toBeLessThan(1);
    expect((await inCueView(page)).tracks).toContain(1);
  });
}

for (const mode of scrollEndModes) {
  test(`${mode.name}, a reveal is measured from where the box's scroll is going: the cue, then the tracklist`, async ({
    page
  }) => {
    await mode.setUp(page);
    await sixtyTracksAtTop(page);
    const textarea = page.getByLabel('Tracklist:');
    // the tracklist still, at its top: the pointer put on a line below stays on that line
    await textarea.evaluate(el => (el.scrollTop = 0));
    expect(await settledListScrollTop(page)).toBe(0);
    if (mode.name === 'without scrollend')
      expect(
        await page.evaluate(() => ['#cue', '#trackList'].map(s => 'onscrollend' in document.querySelector(s)!))
      ).toEqual([false, false]);

    // the cue: lines 60, 51, then 2, each lit before the cue's scroll for the one before has moved it. Track 2's block is
    // in view where the cue still is, not where it is going: it comes back to it
    await lightInTurn(page, 'list', [59, 50, 1]);
    await expect(block(page, 1)).toHaveClass(/linked/);
    const cueLeft = await settledScrollTop(page, '#cue', mode.quietMs);
    expect(Math.abs(cueLeft - (await scrollTopShowing(page, 1)))).toBeLessThan(1);
    expect((await inCueView(page)).tracks).toContain(1);

    // the tracklist: blocks 60, 51, then 6 (the pointer gone from the tracklist first)
    await textarea.dispatchEvent('pointerleave');
    await lightInTurn(page, 'cue', [59, 50, 5]);
    await expect(sourceLine(page, 5)).toHaveClass(/linked/);
    await settledListScrollTop(page, mode.quietMs);
    expect((await inListView(page)).lines).toContain(5);
    // the backdrop went with the text
    expect(await page.locator('.backdrop').evaluate(el => el.scrollTop)).toBe(
      await textarea.evaluate(el => el.scrollTop)
    );
  });

  test(`${mode.name}, a wheel over the tracklist ends its reveal scroll: a line then lit in view where the user left it scrolls nothing`, async ({
    page
  }) => {
    await mode.setUp(page);
    await sixtyTracksAtTop(page);
    const textarea = page.getByLabel('Tracklist:');
    await textarea.evaluate(el => (el.scrollTop = 0));
    await settledListScrollTop(page);
    const list = await box(page, '#trackList');
    // block 60 lit: the tracklist sets off on its smooth scroll down to line 60, and on the way the user's wheel over it
    // takes over
    await lightInTurn(page, 'cue', [59]);
    await page.mouse.move(list.x + list.width / 2, list.y + list.height / 2);
    await page.mouse.wheel(0, -40);
    const left = await settledListScrollTop(page, mode.quietMs);
    await page.mouse.move(5, 5);
    const { lines, maxScrollTop } = await inListView(page);
    // the scroll was cut short, so the line lit next is in view where the user left the tracklist, not at line 60
    expect(left).toBeLessThan(maxScrollTop - list.height / 2);
    const line = lines[0];
    expect(line).toBeLessThan(50);

    await lightInTurn(page, 'cue', [line]);
    await expect(sourceLine(page, line)).toHaveClass(/linked/);
    expect(await settledListScrollTop(page, mode.quietMs)).toBe(left);
  });

  test(`${mode.name}, a scroll the tracklist hears no input for, short of where a reveal was going, ends the reveal there`, async ({
    page
  }) => {
    await mode.setUp(page);
    await sixtyTracksAtTop(page);
    const textarea = page.getByLabel('Tracklist:');
    await textarea.evaluate(el => (el.scrollTop = 0));
    await settledListScrollTop(page);
    // block 60 lit: the tracklist sets off on its smooth scroll down to line 60; on the way, a script puts it halfway
    await lightInTurn(page, 'cue', [59]);
    await expect(sourceLine(page, 59)).toHaveClass(/linked/);
    await textarea.evaluate(el => (el.scrollTop = (el.scrollHeight - el.clientHeight) / 2));
    const left = await settledListScrollTop(page, mode.quietMs);
    const { lines, maxScrollTop } = await inListView(page);
    expect(left).toBeLessThan(maxScrollTop);
    const line = lines[0];
    expect(line).toBeLessThan(50);

    // a line in view there, lit from the cue, scrolls nothing
    await lightInTurn(page, 'cue', [line]);
    await expect(sourceLine(page, line)).toHaveClass(/linked/);
    expect(await settledListScrollTop(page, mode.quietMs)).toBe(left);
  });
}

// --- the keyboard's link from the cue to the tracklist ---------------------------------------------------------------------

test('with the cue focused, ArrowDown and ArrowUp step through the TRACK blocks, lighting each and its line, both in view', async ({
  page
}) => {
  await sixtyTracksAtTop(page);
  const textarea = page.getByLabel('Tracklist:');
  // the tracklist at its bottom: the first lines are out of its view
  await textarea.evaluate(el => (el.scrollTop = el.scrollHeight));
  await settledListScrollTop(page);
  expect((await inListView(page)).lines).not.toContain(2);
  await page.mouse.move(5, 5);
  await cueBox(page).focus();

  // nothing lit: the first press lights the first block in view (track 1), the third track 3
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown');
  await expect(block(page, 2)).toHaveClass(/linked/);
  await expect(linkedBlocks(page)).toHaveCount(1);
  await expect(sourceLine(page, 2)).toHaveClass(/linked/);
  await expect(linkedLines(page)).toHaveCount(1);
  expect(await block(page, 2).textContent()).toMatch(/^ {2}TRACK 03 AUDIO\n/);
  await settledListScrollTop(page);
  expect((await inListView(page)).lines).toContain(2);
  expect((await inCueView(page)).tracks).toContain(2);
  // the arrows moved no caret, and the focus stayed on the cue
  await expect(cueBox(page)).toBeFocused();

  await page.keyboard.press('ArrowUp');
  await expect(block(page, 1)).toHaveClass(/linked/);
  await expect(sourceLine(page, 1)).toHaveClass(/linked/);
  await expect(linkedBlocks(page)).toHaveCount(1);

  // down and down, quicker than the scrolls: the cue and the tracklist follow to track 30, the page stays put
  for (let i = 0; i < 28; i++) await page.keyboard.press('ArrowDown');
  await expect(block(page, 29)).toHaveClass(/linked/);
  await expect(sourceLine(page, 29)).toHaveClass(/linked/);
  await settledScrollTop(page);
  await settledListScrollTop(page);
  expect((await inCueView(page)).tracks).toContain(29);
  expect((await inListView(page)).lines).toContain(29);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  // the first and the last track stay put
  await page.keyboard.press('End');
  await page.keyboard.press('Home');
  for (let i = 0; i < 32; i++) await page.keyboard.press('ArrowUp');
  await expect(block(page, 0)).toHaveClass(/linked/);
});

test('with the cue focused, Page Up/Down, Home, End and Space still scroll it, and Ctrl/Cmd+A still selects it', async ({
  page
}) => {
  await sixtyTracksAtTop(page);
  await page.mouse.move(5, 5);
  await cueBox(page).focus();
  const max = (await inCueView(page)).maxScrollTop;
  const scrollTop = () => cueBox(page).evaluate(el => el.scrollTop);

  await page.keyboard.press('End');
  await expect.poll(scrollTop).toBe(max);
  await page.keyboard.press('Home');
  await expect.poll(scrollTop).toBe(0);
  await page.keyboard.press('PageDown');
  await expect.poll(scrollTop).toBeGreaterThan(200);
  await page.keyboard.press('PageUp');
  await expect.poll(scrollTop).toBe(0);
  await page.keyboard.press('Space');
  await expect.poll(scrollTop).toBeGreaterThan(200);
  // none of them lit a track
  await expect(linkedBlocks(page)).toHaveCount(0);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);

  await page.keyboard.press('ControlOrMeta+A');
  expect(await page.evaluate(() => window.getSelection()?.toString())).toBe(await cueText(page));
});

test('a track the arrow keys lit stays lit under a still pointer, until the pointer moves or the cue loses focus', async ({
  page
}) => {
  await sixtyTracksAtTop(page);
  // the pointer over block 2, left there: the keys step from the track it lit
  await block(page, 1).hover();
  await expect(block(page, 1)).toHaveClass(/linked/);
  await cueBox(page).focus();
  for (let i = 0; i < 12; i++) await page.keyboard.press('ArrowDown');
  await expect(block(page, 13)).toHaveClass(/linked/);
  // the cue scrolled under the pointer: the block now under it is not lit
  await settledScrollTop(page);
  await expect(linkedBlocks(page)).toHaveCount(1);
  await expect(block(page, 13)).toHaveClass(/linked/);

  // the pointer moves: it lights what it is over
  const over = await box(page, '#cue [data-track="12"]');
  await page.mouse.move(over.x + 40, over.y + 10);
  await expect(block(page, 12)).toHaveClass(/linked/);
  await expect(linkedBlocks(page)).toHaveCount(1);

  // the keys again, then the focus leaves the cue: nothing lit
  await page.mouse.move(5, 5);
  await expect(linkedBlocks(page)).toHaveCount(0);
  await cueBox(page).focus();
  await page.keyboard.press('ArrowDown');
  await expect(linkedBlocks(page)).toHaveCount(1);
  await page.getByLabel('Performer:').focus();
  await expect(linkedBlocks(page)).toHaveCount(0);
  await expect(linkedLines(page)).toHaveCount(0);
});

test('a track the arrow keys lit ends when the pointer moves over the tracklist: the line under it lights up', async ({
  page
}) => {
  await sixtyTracksAtTop(page);
  const textarea = page.getByLabel('Tracklist:');
  await textarea.evaluate(el => (el.scrollTop = 0));
  await settledListScrollTop(page);
  const description = page.locator('#linked-track');
  await page.mouse.move(5, 5);
  await cueBox(page).focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown');
  await expect(block(page, 2)).toHaveClass(/linked/);
  await expect(sourceLine(page, 2)).toHaveClass(/linked/);
  await expect(description).toHaveText('Linked: TRACK 03, 06:00');
  // the cue scrolled away from track 7's block, which the line's light must bring back into view
  await settledScrollTop(page);
  await cueBox(page).evaluate(el => (el.scrollTop = el.scrollHeight));
  await settledScrollTop(page);
  expect((await inCueView(page)).tracks).not.toContain(6);

  // the pointer moves onto line 7: its track is lit in both boxes, and named, in place of the key's
  await moveOntoSourceLine(page, 6);
  await expect(block(page, 6)).toHaveClass(/linked/);
  await expect(linkedBlocks(page)).toHaveCount(1);
  await expect(sourceLine(page, 6)).toHaveClass(/linked/);
  await expect(linkedLines(page)).toHaveCount(1);
  await expect(description).toHaveText('Linked: TRACK 07, 18:00');
  await settledScrollTop(page);
  expect((await inCueView(page)).tracks).toContain(6);
  await expect(cueBox(page)).toBeFocused();

  // the keys again, the pointer left over the tracklist: the tracklist scrolls to the key's line under the still
  // pointer, and the key's track stays lit
  for (let i = 0; i < 30; i++) await page.keyboard.press('ArrowDown');
  await expect(block(page, 36)).toHaveClass(/linked/);
  await settledListScrollTop(page);
  expect((await inListView(page)).lines).toContain(36);
  await expect(linkedBlocks(page)).toHaveCount(1);
  await expect(block(page, 36)).toHaveClass(/linked/);
  await expect(linkedLines(page)).toHaveCount(1);
  await expect(sourceLine(page, 36)).toHaveClass(/linked/);

  // until the pointer moves: then the line it is over lights up
  const line = (await inListView(page)).lines[0];
  await hoverSourceLine(page, line);
  await expect(sourceLine(page, line)).toHaveClass(/linked/);
  await expect(linkedLines(page)).toHaveCount(1);
  await expect(block(page, line)).toHaveClass(/linked/);
  await expect(linkedBlocks(page)).toHaveCount(1);
});

test('a track the arrow keys lit stays lit when the tracklist scrolls under a pointer left over it while typing', async ({
  page
}) => {
  await sixtyTracksAtTop(page);
  const textarea = page.getByLabel('Tracklist:');
  // the caret on the last line, the tracklist at its bottom, the pointer left over it; then a key typed there
  await textarea.focus();
  await caretToLine(page, 59);
  await textarea.evaluate(el => (el.scrollTop = el.scrollHeight));
  await settledListScrollTop(page);
  const restingOn = (await inListView(page)).lines[2];
  const line = (await sourceLine(page, restingOn).boundingBox())!;
  const rest = { x: line.x + 40, y: line.y + line.height / 2 };
  await page.mouse.move(rest.x, rest.y);
  await expect(sourceLine(page, restingOn)).toHaveClass(/linked/);
  await page.keyboard.press('End');
  await page.keyboard.type('!');
  await expect(sourceLine(page, 59)).toHaveClass(/linked/);
  // the cue back at its top: the key lights track 1, whose line is out of the tracklist's view
  await settledScrollTop(page);
  await cueBox(page).evaluate(el => (el.scrollTop = 0));
  await settledScrollTop(page);
  expect((await inListView(page)).lines).not.toContain(0);

  await cueBox(page).focus();
  await page.keyboard.press('ArrowDown');
  await expect(block(page, 0)).toHaveClass(/linked/);
  // the tracklist scrolled to line 1 under the still pointer, and the browser's own pointer event there (Chromium sends
  // one for a scroll under the pointer in a headed window, not headless: sent here as it would): the key's track stays
  // lit
  await settledListScrollTop(page);
  expect((await inListView(page)).lines).toContain(0);
  await textarea.dispatchEvent('pointermove', { clientX: rest.x, clientY: rest.y, bubbles: true });
  await expect(block(page, 0)).toHaveClass(/linked/);
  await expect(linkedBlocks(page)).toHaveCount(1);
  await expect(sourceLine(page, 0)).toHaveClass(/linked/);
  await expect(linkedLines(page)).toHaveCount(1);
  await expect(page.locator('#linked-track')).toHaveText('Linked: TRACK 01, 00:00');

  // until the pointer moves over the tracklist: the line it is over lights up
  await hoverSourceLine(page, 4);
  await expect(sourceLine(page, 4)).toHaveClass(/linked/);
  await expect(linkedLines(page)).toHaveCount(1);
  await expect(block(page, 4)).toHaveClass(/linked/);
  await expect(linkedBlocks(page)).toHaveCount(1);
});

test('a track the arrow keys lit stays lit on the first pointer event the cue gets, until one at another place', async ({
  page
}) => {
  await sixtyTracksAtTop(page);
  // the pointer never over the cue (as when it rests there, unmoved, since the page loaded): the keys light track 3
  await page.mouse.move(5, 5);
  await cueBox(page).focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown');
  await expect(block(page, 2)).toHaveClass(/linked/);
  // the browser's own pointer event, at the pointer's resting place over block 6, after a scroll: no move
  const over = await box(page, '#cue [data-track="5"]');
  const at = { clientX: over.x + 40, clientY: over.y + 10, bubbles: true };
  await block(page, 5).dispatchEvent('pointerover', at);
  await block(page, 5).dispatchEvent('pointermove', at);
  await expect(block(page, 2)).toHaveClass(/linked/);
  await expect(linkedBlocks(page)).toHaveCount(1);
  // one at another place is a move: the block under it lights up
  await block(page, 5).dispatchEvent('pointermove', { ...at, clientY: at.clientY + 2 });
  await expect(block(page, 5)).toHaveClass(/linked/);
  await expect(linkedBlocks(page)).toHaveCount(1);
});

test('at the first or the last track, ArrowUp or ArrowDown scrolls the cue on, to its header or its end; the track stays lit', async ({
  page
}) => {
  await sixtyTracksAtTop(page);
  await page.mouse.move(5, 5);
  const scrollTop = () => cueBox(page).evaluate(el => el.scrollTop);
  const performer = cueBox(page).locator('.line', { hasText: 'PERFORMER "Various"' });
  // the cue scrolled to track 1's block, its header (FILE, PERFORMER, TITLE) above the view: the key lights track 1
  await cueBox(page).evaluate((el, top) => (el.scrollTop = top), await scrollTopShowing(page, 0));
  await settledScrollTop(page);
  await expect(performer).not.toBeInViewport();
  await cueBox(page).focus();
  await page.keyboard.press('ArrowDown');
  await expect(block(page, 0)).toHaveClass(/linked/);

  // ArrowUp at the first track: the cue scrolls up to its header, track 1 still lit
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowUp');
  await expect.poll(scrollTop).toBe(0);
  await expect(performer).toBeInViewport();
  await expect(block(page, 0)).toHaveClass(/linked/);
  await expect(linkedBlocks(page)).toHaveCount(1);
  await expect(sourceLine(page, 0)).toHaveClass(/linked/);
  await expect(linkedLines(page)).toHaveCount(1);

  // ArrowDown at the last track, its block's end below the view: the cue scrolls down to its end, track 60 still lit
  const max = (await inCueView(page)).maxScrollTop;
  await cueBox(page).evaluate((el, top) => (el.scrollTop = top), max);
  await settledScrollTop(page);
  for (let i = 0; i < 60; i++) await page.keyboard.press('ArrowDown');
  await expect(block(page, 59)).toHaveClass(/linked/);
  await settledScrollTop(page);
  await cueBox(page).evaluate((el, top) => (el.scrollTop = top), max - 40);
  await settledScrollTop(page);
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown');
  await expect.poll(scrollTop).toBe(max);
  await expect(block(page, 59)).toHaveClass(/linked/);
  await expect(linkedBlocks(page)).toHaveCount(1);
  await expect(sourceLine(page, 59)).toHaveClass(/linked/);
  await expect(linkedLines(page)).toHaveCount(1);
});

for (const mode of scrollEndModes) {
  test(`${mode.name}, ArrowDown at the last track while its block's reveal is under way scrolls on from where the reveal was going: the block ends wholly in view`, async ({
    page
  }) => {
    await mode.setUp(page);
    await sixtyTracksAtTop(page);
    await page.mouse.move(5, 5);
    await cueBox(page).focus();
    // the keys walk to track 59 with no motion (each reveal a jump): track 60's block is below the view
    await page.emulateMedia({ reducedMotion: 'reduce' });
    for (let i = 0; i < 59; i++) await page.keyboard.press('ArrowDown');
    await expect(block(page, 58)).toHaveClass(/linked/);
    await settledScrollTop(page);
    expect((await inCueView(page)).tracks).not.toContain(59);

    // motion back on: ArrowDown lights track 60 and sets off its block's smooth reveal; ArrowDown again, at the last
    // track and before that reveal is over, scrolls the cue on natively
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await expect(block(page, 59)).toHaveClass(/linked/);
    await settledScrollTop(page, '#cue', mode.quietMs);
    expect((await inCueView(page)).tracks).toContain(59);
    await expect(linkedBlocks(page)).toHaveCount(1);
  });
}

test('the tracklist and the cue are described by the track lit, "Linked: TRACK 03, 09:47"; not a live region', async ({
  page
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  // empty: the cue keeps its hint
  await expect(cueBox(page)).toHaveAccessibleDescription('Paste a tracklist to get its cue here.');
  await fillForm(page);
  await page.mouse.move(5, 5);
  // the cue still at its top (the caret's reveal while filling the form over): the keys start from the first block
  // in view, track 1's
  await settledScrollTop(page);
  await cueBox(page).evaluate(el => (el.scrollTop = 0));
  const textarea = page.getByLabel('Tracklist:');
  const description = page.locator('#linked-track');
  await expect(description).toHaveText('');
  await expect(cueBox(page)).toHaveAccessibleDescription('');

  await cueBox(page).focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown');
  await expect(description).toHaveText('Linked: TRACK 03, 09:47');
  await expect(cueBox(page)).toHaveAccessibleDescription('Linked: TRACK 03, 09:47');
  await expect(textarea).toHaveAccessibleDescription('Linked: TRACK 03, 09:47');
  // Chromium's own accessibility tree gives both the description
  const cdp = await page.context().newCDPSession(page);
  const describedBy = async (selector: string) => {
    const { root } = await cdp.send('DOM.getDocument');
    const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector });
    const { nodes } = await cdp.send('Accessibility.getPartialAXTree', { nodeId, fetchRelatives: false });
    return nodes[0].description?.value;
  };
  expect(await describedBy('#cue')).toBe('Linked: TRACK 03, 09:47');
  expect(await describedBy('#trackList')).toBe('Linked: TRACK 03, 09:47');
  // seen, not heard: hidden from sight, and not a live region (nothing announces it as it changes)
  await expect(description).toContainClass('visually-hidden');
  expect(await description.evaluate(el => el.getBoundingClientRect().width)).toBeLessThanOrEqual(1);
  expect(
    await description.evaluate(el => el.closest('[aria-live], [role=status], [role=alert], [role=log]'))
  ).toBeNull();

  // the caret in the tracklist names its track too
  await textarea.focus();
  await caretToLine(page, 6);
  await expect(description).toHaveText('Linked: TRACK 07, 34:02');
  await expect(textarea).toHaveAccessibleDescription('Linked: TRACK 07, 34:02');

  // nothing lit: empty
  await page.getByLabel('Performer:').focus();
  await expect(description).toHaveText('');
  await expect(textarea).toHaveAccessibleDescription('');
});

test('a paste into the tracklist leaves the cue at its top; the caret moved by a key then scrolls it', async ({
  page
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  const textarea = page.getByLabel('Tracklist:');
  await textarea.focus();
  await page.evaluate(text => navigator.clipboard.writeText(text), sixtyTracks);
  await page.keyboard.press('ControlOrMeta+V');
  await expect(textarea).toHaveValue(sixtyTracks);
  // the caret, at the end of the paste, lights the last track; the cue is not scrolled to it
  await expect(block(page, 59)).toHaveClass(/linked/);
  await expect(block(page, 59)).not.toBeInViewport();
  await page.waitForTimeout(600);
  expect(await cueBox(page).evaluate(el => el.scrollTop)).toBe(0);

  // a key moves the caret to another track: the cue scrolls to its block
  await page.keyboard.press('ArrowUp');
  await expect(block(page, 58)).toHaveClass(/linked/);
  await expect(block(page, 58)).toBeInViewport({ ratio: 1 });
  expect(await cueBox(page).evaluate(el => el.scrollTop)).toBeGreaterThan(0);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

// --- A4.3 the counter rolls up ------------------------------------------------------------------------------------------

const save = (page: Page) =>
  Promise.all([
    page.waitForResponse(res => isCounterPost(res.request())),
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download .cue' }).click()
  ]);

test('a counted save rolls the changed digits up to the new count, a duplicate rolls nothing', async ({ page }) => {
  await page.goto('/');
  const counter = page.getByTestId('cues-counter');
  await expect(counter).toMatchAriaSnapshot('- paragraph: 42 cues made');
  // the first count does not roll
  await expect(counter.locator('.reel.roll')).toHaveCount(0);
  await fillForm(page);
  await save(page);
  await expect(counter).toMatchAriaSnapshot('- paragraph: 43 cues made');

  // only the units roll, from 2 to 3: 400 ms on the custom curve, by transform
  const reel = counter.locator('.reel.roll');
  await expect(reel).toHaveCount(1);
  await expect(reel).toHaveText('3');
  await expect(reel).toHaveAttribute('data-from', '2');
  // (Svelte scopes the keyframes' name to the component)
  await expect(reel).toHaveCSS('animation-name', /-roll$/);
  await expect(reel).toHaveCSS('animation-duration', '0.4s');
  await expect(reel).toHaveCSS('animation-timing-function', 'cubic-bezier(0.16, 1, 0.3, 1)');
  // the old digit is drawn, not text, and the rolling number is hidden from assistive technology: a screen reader
  // gets the new count's sentence only, whole
  expect(await reel.evaluate(el => getComputedStyle(el, '::before').content)).toMatch(/^attr\(data-from\)|^"2"/);
  await expect(reel.locator('xpath=ancestor::*[@aria-hidden="true"]')).toHaveCount(1);
  expect(await counter.ariaSnapshot()).toBe('- paragraph: 43 cues made');
  await expect(counter.locator('[aria-hidden="true"]')).toHaveText('43 cues made');
  // the roll ends: nothing keeps animating
  await expect.poll(() => counter.evaluate(el => el.getAnimations({ subtree: true }).length)).toBe(0);

  // the same cue again: skipped as a duplicate, not posted, nothing rolls
  await reel.evaluate(el => el.setAttribute('data-test-mark', ''));
  await page.getByRole('button', { name: 'Copy', exact: true }).click();
  await expect(page.getByTestId('copy-status')).toHaveText('Copied');
  await page.waitForTimeout(500);
  expect(posts).toHaveLength(1);
  await expect(counter).toMatchAriaSnapshot('- paragraph: 43 cues made');
  await expect(counter.locator('.reel[data-test-mark]')).toHaveCount(1);
  expect(await counter.evaluate(el => el.getAnimations({ subtree: true }).length)).toBe(0);
});

test('a carry rolls every digit it changes', async ({ page }) => {
  await page.route('**/api/counter', route =>
    route.request().method() === 'POST'
      ? route.fulfill({ json: { counter: 1000 } })
      : route.fulfill({ json: { counter: 999 } })
  );
  await page.goto('/');
  const counter = page.getByTestId('cues-counter');
  await expect(counter).toMatchAriaSnapshot('- paragraph: 999 cues made');
  await fillForm(page);
  await save(page);
  await expect(counter).toMatchAriaSnapshot('- paragraph: 1,000 cues made');
  expect(
    await counter
      .locator('.reel.roll')
      .evaluateAll(els => els.map(el => `${el.getAttribute('data-from')}>${el.textContent}`))
  ).toEqual(['>1', '>,', '9>0', '9>0', '9>0']);
});

test('no roll under prefers-reduced-motion: the new count shows at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const counter = page.getByTestId('cues-counter');
  await expect(counter).toMatchAriaSnapshot('- paragraph: 42 cues made');
  await fillForm(page);
  await save(page);
  await expect(counter).toMatchAriaSnapshot('- paragraph: 43 cues made');
  await expect(counter.locator('.reel.roll')).toHaveCSS('animation-name', 'none');
  expect(await counter.evaluate(el => el.getAnimations({ subtree: true }).length)).toBe(0);
  // nor any eased tint or scroll on the cue
  await hoverSourceLine(page, 2);
  await expect(block(page, 2)).toHaveCSS('transition-duration', '0s');
});

// --- A4.4 typing in a long list stays responsive ---------------------------------------------------------------------

const threeHundredTracks = Array.from(
  { length: 300 },
  (_, i) =>
    `${String(i + 1).padStart(3, '0')}. Artist ${i + 1} – Track ${i + 1} ${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`
).join('\n');

test('typing in a 300-track list updates the cue within a frame budget', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await fillForm(page, threeHundredTracks);
  await expect(block(page, 299)).toContainText('TRACK 300 AUDIO');
  const textarea = page.getByLabel('Tracklist:');
  // the caret at the end of track 150's title, in the middle of the list
  await textarea.evaluate(el => {
    const ta = el as HTMLTextAreaElement;
    const at = ta.value.indexOf(' 74:30', ta.value.indexOf('150. Artist'));
    ta.focus();
    ta.setSelectionRange(at, at);
  });
  await expect(block(page, 149)).toHaveClass(/linked/);
  // marks the line elements now on the page, to see which ones typing replaces
  await page.evaluate(() =>
    document.querySelectorAll('#cue .line').forEach(el => el.setAttribute('data-test-mark', ''))
  );

  // from each key press to the cue's DOM updated and laid out (what blocks the next frame)
  await page.evaluate(() => {
    const w = window as unknown as { keyTimes: number[] };
    w.keyTimes = [];
    const cue = document.getElementById('cue')!;
    let start = 0;
    document.addEventListener('keydown', () => (start = performance.now()), { capture: true });
    new MutationObserver(() => {
      if (!start) return;
      void cue.offsetHeight;
      w.keyTimes.push(performance.now() - start);
      start = 0;
    }).observe(cue, { subtree: true, childList: true, characterData: true });
  });
  const typed = ' (Extended Mix)';
  await page.keyboard.type(typed);
  await expect(block(page, 149)).toContainText('TITLE "Track 150 (Extended Mix)"');
  const times = await page.evaluate(() => (window as unknown as { keyTimes: number[] }).keyTimes);
  // a space at the end of the title changes nothing in the cue (core trims it): every other key changed it
  expect(times).toHaveLength(typed.replace(/ /g, '').length);
  const sorted = [...times].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  const max = sorted.at(-1)!;
  test.info().annotations.push({
    type: 'A4.4',
    description: `300 tracks, ${times.length} keys: median ${median.toFixed(1)} ms, max ${max.toFixed(1)} ms`
  });
  // a frame is 16.7 ms: the work of a key press fits well inside a few frames, so typing never lags visibly
  expect(median).toBeLessThan(16);
  expect(max).toBeLessThan(50);
  // only the changed line was replaced: every other line of the cue is the element it was
  const lines = await page.locator('#cue .line').count();
  await expect(page.locator('#cue .line[data-test-mark]')).toHaveCount(lines - 1);
  await expect(block(page, 149).locator('.line:not([data-test-mark])')).toHaveText(
    '    TITLE "Track 150 (Extended Mix)"\n'
  );
});
