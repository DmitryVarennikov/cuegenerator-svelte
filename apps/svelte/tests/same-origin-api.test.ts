import { expect, test } from '@playwright/test';

// Firebase Hosting rewrites /api and /api/** to the "api" function (firebase.json), so the built site must call the API
// on its own origin with relative URLs, never cloudfunctions.net cross-origin.
test('the built site calls the API on its own origin', async ({ page }) => {
  await page.route(/google-analytics\.com|googletagmanager\.com|firebase(installations)?\.googleapis\.com/, route =>
    route.abort()
  );
  const apiCalls: string[] = [];
  page.on('request', request => {
    const { pathname } = new URL(request.url());
    if (pathname === '/api' || pathname.startsWith('/api/')) apiCalls.push(request.url());
  });
  await page.route('**/api', route => route.fulfill({ json: { token: 'test-token' } }));
  await page.route('**/api/counter', route => route.fulfill({ json: { counter: 42 } }));

  await page.goto('/');
  await expect(page.getByTitle('cues-counter')).toHaveText('42');

  const origin = new URL(page.url()).origin;
  expect(apiCalls).toEqual([`${origin}/api`, `${origin}/api/counter`]);
});
