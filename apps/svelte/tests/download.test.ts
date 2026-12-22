import { readFile } from 'node:fs/promises';
import { expect, test, type Page, type Request } from './fixtures';

type BlobCalls = { created: { url: string; type: string }[]; revoked: string[] };

/** Records each object URL the page makes (with its Blob's type) and each one it revokes. */
async function recordObjectUrls(page: Page) {
  await page.addInitScript(() => {
    const calls: BlobCalls = { created: [], revoked: [] };
    (window as unknown as { blobCalls: BlobCalls }).blobCalls = calls;
    const create = URL.createObjectURL.bind(URL);
    const revoke = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = (obj: Blob | MediaSource) => {
      const url = create(obj);
      calls.created.push({ url, type: obj instanceof Blob ? obj.type : 'MediaSource' });
      return url;
    };
    URL.revokeObjectURL = (url: string) => {
      calls.revoked.push(url);
      revoke(url);
    };
  });
}
const blobCalls = (page: Page) => page.evaluate(() => (window as unknown as { blobCalls: BlobCalls }).blobCalls);

test('the download is the cue text, byte for byte, as a UTF-8 text Blob whose URL is revoked', async ({ page }) => {
  await page.route('**/api', route => route.fulfill({ json: { token: 'test-token' } }));
  const posts: Request[] = [];
  await page.route('**/api/counter', route => {
    if (route.request().method() === 'POST') posts.push(route.request());
    return route.fulfill({ json: { counter: 43 } });
  });
  await recordObjectUrls(page);

  await page.goto('/');
  // non-ASCII on purpose: the bytes must be the cue's UTF-8, unchanged
  await page.getByLabel('Performer:').fill('Motörhead');
  await page.getByLabel('Title:').fill('Ace of Spades — Live in Москва');
  await page.getByLabel('File name:').fill('ace of spades.flac');
  await page.getByLabel('File type:').selectOption('FLAC');
  await page.getByLabel('Tracklist:').fill('Ace of Spades\nLove Me Like a Reptile\nShoot You in the Back');
  await page.getByLabel('Timings:').fill('00:00:00\n02:49:00\n06:12:00');

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('input[type=button]', { hasText: 'Save Cue to file' }).click()
  ]);

  expect(download.suggestedFilename()).toBe('ace of spades.cue');
  const bytes = await readFile(await download.path());
  const shown = await page.locator('#cue').inputValue();
  expect(shown).toContain('PERFORMER "Motörhead"');
  expect(bytes.equals(Buffer.from(shown, 'utf8'))).toBe(true);
  // and the cue the save posts (the raw cue text, not the textarea's) is the same text
  await expect.poll(() => posts.length).toBe(1);
  expect(bytes.equals(Buffer.from(posts[0].postDataJSON().cue, 'utf8'))).toBe(true);

  const { created } = await blobCalls(page);
  expect(created).toHaveLength(1);
  expect(created[0].type).toBe('text/plain;charset=utf-8');
  await expect.poll(async () => (await blobCalls(page)).revoked).toEqual([created[0].url]);
});

test('a cue without a file name downloads as Untitled.cue', async ({ page }) => {
  await page.route('**/api', route => route.fulfill({ json: { token: 'test-token' } }));
  await page.route('**/api/counter', route => route.fulfill({ json: { counter: 43 } }));
  await page.goto('/');
  await page.getByLabel('Performer:').fill('Kreator');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('input[type=button]', { hasText: 'Save Cue to file' }).click()
  ]);
  expect(download.suggestedFilename()).toBe('Untitled.cue');
  const bytes = await readFile(await download.path());
  expect(bytes.toString('utf8')).toBe(await page.locator('#cue').inputValue());
});
