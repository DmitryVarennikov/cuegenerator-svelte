import { expect, test } from './fixtures';

// The fixture (tests/fixtures.ts) must keep every e2e test off production analytics, Firebase and reCAPTCHA.
test('no request leaves the preview server: analytics, Firebase and reCAPTCHA are all blocked', async ({ page }) => {
  await page.route('**/api', route => route.fulfill({ json: { token: 'test-token' } }));
  await page.route('**/api/counter', route => route.fulfill({ json: { counter: 42 } }));
  const finished: string[] = [];
  const blocked: string[] = [];
  page.on('requestfinished', request => finished.push(request.url()));
  page.on('requestfailed', request => blocked.push(new URL(request.url()).host));

  await page.goto('/');
  await expect(page.getByTestId('cues-counter')).toMatchAriaSnapshot('- paragraph: 42 cues made');
  await page.goto('/help');
  await expect(page.getByRole('navigation', { name: 'Audio editors' })).toBeVisible();

  const origin = new URL(page.url()).origin;
  expect(finished.filter(url => new URL(url).origin !== origin)).toEqual([]);
  // the production build did try them: GA4's gtag.js and reCAPTCHA Enterprise
  expect(blocked).toContain('www.googletagmanager.com');
  expect(blocked).toContain('www.google.com');
});
