import { expect, test, type Page } from '@playwright/test';

/** Stubs the counter API (never bump the public counter from tests) and blocks analytics. */
async function stubNetwork(page: Page) {
  await page.route(/google-analytics\.com|googletagmanager\.com|firebase(installations)?\.googleapis\.com/, route =>
    route.abort()
  );
  await page.route('**/api', route => route.fulfill({ json: { token: 'test-token' } }));
  await page.route('**/api/counter', route => route.fulfill({ json: { counter: 42 } }));
}

const loadButton = (page: Page) => page.locator('input[type=button]', { hasText: 'Load my prev Cue' });
const saveButton = (page: Page) => page.locator('input[type=button]', { hasText: 'Save Cue to file' });

async function expectSavedCue(page: Page) {
  await expect(page.getByLabel('Performer:')).toHaveValue('Kreator');
  await expect(page.getByLabel('Title:')).toHaveValue('Outcast');
  await expect(page.getByLabel('File name:')).toHaveValue('outcast.aac');
  await expect(page.getByLabel('File type:')).toHaveValue('AAC');
  await expect(page.getByLabel('Tracklist:')).toHaveValue('Forever\nPhobia');
  await expect(page.getByLabel('Timings:')).toHaveValue('00:00:00\n03:23:00');
  await expect(page.locator('#cue')).toHaveValue(/TITLE "Outcast"[\s\S]*INDEX 01 03:23:00/);
}

async function editForm(page: Page) {
  await page.getByLabel('Title:').fill('Something else');
  await page.getByLabel('File type:').selectOption('FLAC');
  await page.getByLabel('Timings:').fill('');
  await expect(page.locator('#cue')).toHaveValue(/TITLE "Something else"/);
}

test.beforeEach(async ({ page }) => {
  await stubNetwork(page);
});

test('Load my prev Cue brings the saved cue back into the form every time it is clicked', async ({ page }) => {
  await page.goto('/');
  await expect(loadButton(page)).toBeDisabled();

  await page.getByLabel('Performer:').fill('Kreator');
  await page.getByLabel('Title:').fill('Outcast');
  await page.getByLabel('File name:').fill('outcast.aac');
  await page.getByLabel('File type:').selectOption('AAC');
  await page.getByLabel('Tracklist:').fill('Forever\nPhobia');
  await page.getByLabel('Timings:').fill('00:00:00\n03:23:00');
  await Promise.all([page.waitForEvent('download'), saveButton(page).click()]);
  await expect(loadButton(page)).toBeEnabled();

  await editForm(page);
  await loadButton(page).click();
  await expectSavedCue(page);

  // the same cue again: the form is reset to it again
  await editForm(page);
  await loadButton(page).click();
  await expectSavedCue(page);

  // twice in a row, without an edit in between
  await loadButton(page).click();
  await expectSavedCue(page);

  // the history survives a reload
  await page.reload();
  await expect(page.getByLabel('Title:')).toHaveValue('');
  await loadButton(page).click();
  await expectSavedCue(page);
});
