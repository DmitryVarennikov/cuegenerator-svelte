import { describe, it, expect, vi } from 'vitest';
import { buildCounterPayload, createCounterPoster, createLastPostedCue, isSameCue, lastPostedCueKey } from './save';
import type { CueState } from './types';

const input = {
  performer: 'Kreator',
  title: 'Outcast',
  fileName: 'outcast.aac',
  fileType: 'AAC',
  trackList: 'Forever\nPhobia',
  regionsList: '00:00:00\n03:23:00'
};
const cue = 'PERFORMER "Kreator"\nTITLE "Outcast"\nFILE "outcast.aac" AAC\n';
const cueState: CueState = { input, output: { cue } };

describe('isSameCue', () => {
  it('is not the same when nothing was saved before', () => {
    expect(isSameCue(cueState, undefined)).toBe(false);
  });
  it('is the same when the cue equals the saved one', () => {
    expect(isSameCue(cueState, { input: { ...input }, output: { cue } })).toBe(true);
  });
  it('is the same when only input that does not change the cue differs', () => {
    expect(isSameCue(cueState, { input: { ...input, trackList: input.trackList + '\n' }, output: { cue } })).toBe(true);
  });
  it('is not the same when the cue differs from the saved one', () => {
    expect(isSameCue(cueState, { input, output: { cue: cue.replace('Outcast', 'Endorama') } })).toBe(false);
  });
});

describe('buildCounterPayload', () => {
  it('sends the cue, its input, the clientId and the appVersion', () => {
    expect(buildCounterPayload(cueState, { clientId: 'client-id', appVersion: 'abc1234' })).toEqual({
      ...input,
      cue,
      clientId: 'client-id',
      appVersion: 'abc1234'
    });
  });
  it('leaves out a missing clientId and appVersion', () => {
    const payload = buildCounterPayload(cueState, {});
    expect(payload).toEqual({ ...input, cue });
    expect(Object.keys(payload)).not.toContain('clientId');
    expect(Object.keys(payload)).not.toContain('appVersion');
  });
  it('sends the diagnostics of the cue', () => {
    const diagnostics = { timingWarning: 'missing', durationsConverted: false, timingsSource: 'none' } as const;
    const payload = buildCounterPayload({ input, output: { cue, diagnostics } }, { appVersion: 'dev' });
    expect(payload).toEqual({ ...input, cue, appVersion: 'dev', diagnostics });
  });
});

const memoryStorage = (): Storage => {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: key => data.get(key) ?? null,
    key: index => [...data.keys()][index] ?? null,
    removeItem: key => void data.delete(key),
    setItem: (key, value) => void data.set(key, value)
  };
};
const throwingStorage = (): Storage => {
  const storage = memoryStorage();
  storage.getItem = () => {
    throw new DOMException('denied', 'SecurityError');
  };
  storage.setItem = () => {
    throw new DOMException('full', 'QuotaExceededError');
  };
  return storage;
};

describe('createLastPostedCue', () => {
  it('keeps the last posted cue in the storage, so it survives a reload', () => {
    const storage = memoryStorage();
    createLastPostedCue(() => storage).set(cue);
    expect(storage.getItem(lastPostedCueKey)).toBe(cue);
    expect(createLastPostedCue(() => storage).get()).toBe(cue);
  });
  it('keeps it in memory when the storage throws', () => {
    const lastPosted = createLastPostedCue(throwingStorage);
    expect(lastPosted.get()).toBeUndefined();
    lastPosted.set(cue);
    expect(lastPosted.get()).toBe(cue);
  });
  it('prefers the cue set in this session when the storage keeps an older one it cannot overwrite', () => {
    const storage = memoryStorage();
    storage.setItem(lastPostedCueKey, 'older cue');
    storage.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError');
    };
    const lastPosted = createLastPostedCue(() => storage);
    expect(lastPosted.get()).toBe('older cue');
    lastPosted.set(cue);
    expect(lastPosted.get()).toBe(cue);
  });
  it('keeps it in memory outside a browser', () => {
    const lastPosted = createLastPostedCue(() => undefined);
    lastPosted.set(cue);
    expect(lastPosted.get()).toBe(cue);
  });
});

describe('createCounterPoster', () => {
  const setup = () => {
    const postCounterOnce = createCounterPoster(createLastPostedCue(memoryStorage));
    return { postCounterOnce };
  };

  it('posts a new cue and returns the counter', async () => {
    const { postCounterOnce } = setup();
    const post = vi.fn(async () => 7);
    expect(await postCounterOnce(cue, post)).toBe(7);
    expect(post).toHaveBeenCalledTimes(1);
  });
  it('does not post a cue equal to the last posted one again', async () => {
    const { postCounterOnce } = setup();
    const post = vi.fn(async () => 7);
    await postCounterOnce(cue, post);
    expect(await postCounterOnce(cue, post)).toBeUndefined();
    expect(post).toHaveBeenCalledTimes(1);
  });
  it('posts a changed cue', async () => {
    const { postCounterOnce } = setup();
    const post = vi.fn(async () => 7);
    await postCounterOnce(cue, post);
    await postCounterOnce(cue + 'REM changed\n', post);
    expect(post).toHaveBeenCalledTimes(2);
  });
  it('posts the same cue again when the previous post failed', async () => {
    const { postCounterOnce } = setup();
    const post = vi.fn<[], Promise<number | undefined>>().mockResolvedValueOnce(undefined).mockResolvedValueOnce(8);
    expect(await postCounterOnce(cue, post)).toBeUndefined();
    expect(await postCounterOnce(cue, post)).toBe(8);
    expect(post).toHaveBeenCalledTimes(2);
  });
  it('posts the same cue again when the previous post threw', async () => {
    const { postCounterOnce } = setup();
    const post = vi
      .fn<[], Promise<number | undefined>>()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(8);
    await expect(postCounterOnce(cue, post)).rejects.toThrow('offline');
    expect(await postCounterOnce(cue, post)).toBe(8);
  });
  it('does not post while a post is in flight (double click)', async () => {
    const { postCounterOnce } = setup();
    let resolve: (counter: number) => void = () => undefined;
    const post = vi.fn(() => new Promise<number>(r => (resolve = r)));

    const first = postCounterOnce(cue, post);
    expect(await postCounterOnce(cue + 'REM other\n', post)).toBeUndefined();
    resolve(9);
    expect(await first).toBe(9);
    expect(post).toHaveBeenCalledTimes(1);
  });
  it('posts again after the in-flight post finished', async () => {
    const { postCounterOnce } = setup();
    const post = vi.fn(async () => 7);
    await postCounterOnce(cue, post);
    await postCounterOnce(cue + 'REM other\n', post);
    expect(post).toHaveBeenCalledTimes(2);
  });
  it('a counter of 0 still counts as posted', async () => {
    const { postCounterOnce } = setup();
    const post = vi.fn(async () => 0);
    await postCounterOnce(cue, post);
    await postCounterOnce(cue, post);
    expect(post).toHaveBeenCalledTimes(1);
  });
});
