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

test('the download is the cue text, byte for byte, as a binary Blob whose URL is revoked after 40 s', async ({
  page
}) => {
  await page.route('**/api', route => route.fulfill({ json: { token: 'test-token' } }));
  const posts: Request[] = [];
  await page.route('**/api/counter', route => {
    if (route.request().method() === 'POST') posts.push(route.request());
    return route.fulfill({ json: { counter: 43 } });
  });
  await recordObjectUrls(page);
  // the page's timers run on a fake clock, so the test need not wait the 40 s before the URL is revoked
  await page.clock.install();

  await page.goto('/');
  // non-ASCII on purpose: the bytes must be the cue's UTF-8, unchanged
  await page.getByLabel('Performer:').fill('Motörhead');
  await page.getByLabel('Title:').fill('Ace of Spades — Live in Москва');
  await page.getByLabel('File name:').fill('ace of spades.flac');
  await page.getByLabel('File type:').selectOption('FLAC');
  await page.getByLabel('Tracklist:').fill('Ace of Spades\nLove Me Like a Reptile\nShoot You in the Back');
  await page.getByLabel('Timings:').fill('00:00:00\n02:49:00\n06:12:00');

  // from the click on, the page's time moves only when the test moves it
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download .cue' }).click()
  ]);

  expect(download.suggestedFilename()).toBe('ace of spades.cue');
  const bytes = await readFile(await download.path());
  const shown = (await page.locator('#cue').textContent()) ?? '';
  expect(shown).toContain('PERFORMER "Motörhead"');
  expect(bytes.equals(Buffer.from(shown, 'utf8'))).toBe(true);
  // the save's POST waits (at most a timeout) for App Check: let the clock run that out
  await page.clock.runFor(1000);
  // and the cue the save posts (the raw cue text, not the cue box's) is the same text
  await expect.poll(() => posts.length).toBe(1);
  expect(bytes.equals(Buffer.from(posts[0].postDataJSON().cue, 'utf8'))).toBe(true);
  expect(posts[0].postDataJSON().saveSource).toBe('download');

  const { created } = await blobCalls(page);
  expect(created).toHaveLength(1);
  // a generic binary type: text/plain could make a browser save it as .cue.txt
  expect(created[0].type).toBe('application/octet-stream');
  // the URL stays valid while the download may still be starting (Safari reads it late), and is freed after 40 s
  await page.clock.runFor(37_000);
  expect((await blobCalls(page)).revoked).toEqual([]);
  await page.clock.runFor(2_000);
  await expect.poll(async () => (await blobCalls(page)).revoked).toEqual([created[0].url]);
});

test('a cue without a file name downloads as Untitled.cue', async ({ page }) => {
  await page.route('**/api', route => route.fulfill({ json: { token: 'test-token' } }));
  await page.route('**/api/counter', route => route.fulfill({ json: { counter: 43 } }));
  await page.goto('/');
  await page.getByLabel('Performer:').fill('Kreator');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download .cue' }).click()
  ]);
  expect(download.suggestedFilename()).toBe('Untitled.cue');
  const bytes = await readFile(await download.path());
  expect(bytes.toString('utf8')).toBe(await page.locator('#cue').textContent());
});
