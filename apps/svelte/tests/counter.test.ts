import { expect, test, type Page } from './fixtures';

const counter = (page: Page) => page.getByTestId('cues-counter');

async function stubCounter(page: Page, reply: { status?: number; json?: unknown; body?: string }) {
  await page.route('**/api', route => route.fulfill({ json: { token: 'test-token' } }));
  await page.route('**/api/counter', route => route.fulfill(reply));
}

// the suite runs in en-US (playwright.config.ts), whose thousands separator is a comma
test('the counter is a sentence with the thousands separator', async ({ page }) => {
  await stubCounter(page, { json: { counter: 48213 } });
  await page.goto('/');
  await expect(counter(page)).toMatchAriaSnapshot('- paragraph: 48,213 cues made');
  // plain text, so a screen reader reads the sentence (no title or tooltip in the way)
  await expect(counter(page)).not.toHaveAttribute('title');
  // one run of text, the sentence whole: the drawn number, a box per digit, is hidden from assistive technology
  const sentence = counter(page).locator('.visually-hidden');
  await expect(sentence).toHaveText('48,213 cues made');
  await expect(sentence.locator('*')).toHaveCount(0);
  const drawn = counter(page).locator('[aria-hidden="true"]');
  await expect(drawn).toHaveCount(1);
  await expect(drawn).toHaveText('48,213 cues made');
  await expect(drawn).toBeVisible();
  await expect(drawn.locator('.digit')).toHaveCount(6);
  // the a11y tree has the sentence only, once: no digit of its own, nor the digit a roll starts from
  expect(await counter(page).ariaSnapshot()).toBe('- paragraph: 48,213 cues made');
});

test('one cue reads in the singular', async ({ page }) => {
  await stubCounter(page, { json: { counter: 1 } });
  await page.goto('/');
  await expect(counter(page)).toMatchAriaSnapshot('- paragraph: 1 cue made');
});

test.describe('in a de-DE browser', () => {
  test.use({ locale: 'de-DE' });

  test("the counter takes the browser locale's thousands separator", async ({ page }) => {
    await stubCounter(page, { json: { counter: 48213 } });
    await page.goto('/');
    await expect(counter(page)).toMatchAriaSnapshot('- paragraph: 48.213 cues made');
  });
});

/** Waits until the page has had the counter's answer, then a little longer for it to render. */
async function loadAndSettle(page: Page) {
  const counterRead = page.waitForResponse(res => res.url().endsWith('/api/counter'));
  await page.goto('/');
  await counterRead;
  await page.waitForTimeout(300);
}

test('the counter is not rendered when the GET fails (no "0")', async ({ page }) => {
  await stubCounter(page, { status: 500, body: 'Internal Server Error' });
  await loadAndSettle(page);
  await expect(counter(page)).toHaveCount(0);
  await expect(page.getByRole('banner')).toBeVisible();
  await expect(page.getByRole('banner')).not.toContainText('0');
  // the rest of the header is still there
  await expect(page.getByRole('link', { name: 'Feedback' })).toBeVisible();
});

test('the counter is not rendered when the GET is refused (an error body, no count)', async ({ page }) => {
  await stubCounter(page, { status: 403, json: { error: 'forbidden' } });
  await loadAndSettle(page);
  await expect(counter(page)).toHaveCount(0);
});

test('the counter is not rendered when the API cannot be reached', async ({ page }) => {
  await page.route('**/api', route => route.abort('connectionfailed'));
  await page.route('**/api/counter', route => route.abort('connectionfailed'));
  await page.goto('/');
  await page.waitForTimeout(1000);
  await expect(counter(page)).toHaveCount(0);
});

test('the counter is not rendered before the count has loaded', async ({ page }) => {
  let answer: () => void = () => undefined;
  const answered = new Promise<void>(resolve => (answer = resolve));
  await page.route('**/api', route => route.fulfill({ json: { token: 'test-token' } }));
  await page.route('**/api/counter', async route => {
    await answered;
    await route.fulfill({ json: { counter: 42 } });
  });

  await page.goto('/');
  await expect(page.getByLabel('Performer:')).toBeVisible();
  await expect(counter(page)).toHaveCount(0);
  answer();
  await expect(counter(page)).toMatchAriaSnapshot('- paragraph: 42 cues made');
});

test('a save whose answer has no valid count keeps the count shown', async ({ page }) => {
  await page.route('**/api', route => route.fulfill({ json: { token: 'test-token' } }));
  const answers = [{ counter: '48213' }, { counter: -1 }, { counter: 1.5 }];
  let posts = 0;
  await page.route('**/api/counter', route =>
    route.request().method() === 'POST'
      ? route.fulfill({ json: answers[posts++] })
      : route.fulfill({ json: { counter: 42 } })
  );
  await page.goto('/');
  await expect(counter(page)).toMatchAriaSnapshot('- paragraph: 42 cues made');

  for (let i = 0; i < answers.length; i++) {
    // a different cue each time, so each save is posted
    await page.getByLabel('Performer:').fill(`Kreator ${i}`);
    const answered = page.waitForResponse(
      res => res.request().method() === 'POST' && res.url().endsWith('/api/counter')
    );
    await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download .cue' }).click()]);
    await answered;
    await page.waitForTimeout(200);
    await expect(counter(page)).toMatchAriaSnapshot('- paragraph: 42 cues made');
  }
  expect(posts).toBe(3);
});
