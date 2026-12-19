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

/** Loads the previous cue by mouse or by keyboard (Enter on the focused button), then checks the form. */
async function loadPrevCue(page: Page, by: 'click' | 'keyboard') {
  if (by === 'click') {
    await loadButton(page).click();
  } else {
    await loadButton(page).focus();
    await page.keyboard.press('Enter');
  }
  await expectSavedCue(page);
  // the user goes on typing into Performer; the remounted field's autofocus alone leaves focus on the button
  await expect(page.getByLabel('Performer:')).toBeFocused();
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
  await expect(page.getByLabel('Performer:')).toBeFocused();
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
  await loadPrevCue(page, 'click');

  // the same cue again: the form is reset to it again
  await editForm(page);
  await loadPrevCue(page, 'keyboard');

  // twice in a row, without an edit in between
  await loadPrevCue(page, 'keyboard');
  await loadPrevCue(page, 'click');

  // the history survives a reload
  await page.reload();
  await expect(page.getByLabel('Title:')).toHaveValue('');
  await expect(page.getByLabel('Performer:')).toBeFocused();
  await loadPrevCue(page, 'keyboard');
});
