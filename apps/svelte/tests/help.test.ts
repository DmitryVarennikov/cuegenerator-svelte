import { expect, test } from './fixtures';

test('help page expects a table of contents', async ({ page }) => {
  await page.goto('/help');
  await expect(page.getByRole('list')).toBeVisible();
});
