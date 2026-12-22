import { afterEach, describe, it, expect, vi } from 'vitest';
import { get } from 'svelte/store';
import type { CueState } from './types';

const cueState: CueState = {
  input: { performer: 'P', title: 'T', fileName: 'f.mp3', fileType: 'MP3', trackList: 'A', regionsList: '' },
  output: { cue: 'PERFORMER "P"\n' }
};

const throwingStorage = {
  getItem: () => {
    throw new DOMException('denied', 'SecurityError');
  },
  setItem: () => {
    throw new DOMException('full', 'QuotaExceededError');
  }
};

/** stores.ts decides at import whether it runs in a browser, so stub the storage first and import it fresh */
const globals = globalThis as Record<string, unknown>;
async function importStoresWith(storage: unknown) {
  globals.window = { localStorage: storage };
  globals.localStorage = storage;
  vi.resetModules();
  return import('./stores');
}

describe('createCueHistoryStore', () => {
  afterEach(() => {
    delete globals.window;
    delete globals.localStorage;
  });

  it('keeps the history in memory when the local storage throws', async () => {
    const { createCueHistoryStore } = await importStoresWith(throwingStorage);
    const store = createCueHistoryStore();
    expect(get(store)).toBeUndefined();

    expect(() => store.set(cueState)).not.toThrow();
    expect(get(store)).toEqual(cueState);
    expect(store.current()).toEqual(cueState);
  });
  it('starts empty when the stored history is not valid JSON', async () => {
    const { createCueHistoryStore } = await importStoresWith({ getItem: () => '{oops', setItem: vi.fn() });
    expect(get(createCueHistoryStore())).toBeUndefined();
  });
  it('still writes the history to the local storage when it works', async () => {
    const setItem = vi.fn();
    const { createCueHistoryStore, cueHistoryKey } = await importStoresWith({ getItem: () => null, setItem });
    const store = createCueHistoryStore();
    store.set(cueState);
    expect(setItem).toHaveBeenCalledTimes(1);
    expect(setItem).toHaveBeenLastCalledWith(cueHistoryKey, JSON.stringify([cueState]));
  });
  it('never writes the local storage when the last cue is read, so a stale tab keeps a newer save of another', async () => {
    const older: CueState = { ...cueState, output: { cue: 'PERFORMER "older"\n' } };
    const newer = JSON.stringify([cueState, older]); // what another tab saved since this one loaded
    let stored = JSON.stringify([older]);
    const setItem = vi.fn((_key: string, value: string) => (stored = value));
    const { createCueHistoryStore } = await importStoresWith({ getItem: () => stored, setItem });
    const store = createCueHistoryStore();
    stored = newer;

    expect(store.current()).toEqual(older);
    expect(get(store)).toEqual(older);
    const unsubscribe = store.subscribe(() => undefined);
    unsubscribe();
    expect(setItem).not.toHaveBeenCalled();
    expect(stored).toBe(newer);
  });
  it('keeps the newest cues first, at most the limit plus one', async () => {
    const setItem = vi.fn();
    const { createCueHistoryStore, cueHistoryKey } = await importStoresWith({ getItem: () => null, setItem });
    const store = createCueHistoryStore(2);
    const cues = [1, 2, 3, 4].map(n => ({ ...cueState, output: { cue: `TITLE "${n}"\n` } }));
    for (const cue of cues) store.set(cue);
    expect(store.current()).toEqual(cues[3]);
    expect(setItem).toHaveBeenLastCalledWith(cueHistoryKey, JSON.stringify([cues[3], cues[2], cues[1]]));
  });
});

describe('apiCueCounterStore', () => {
  it('holds no count until one has loaded, so no "0" is ever shown', async () => {
    vi.resetModules();
    const { apiCueCounterStore } = await import('./stores');
    expect(get(apiCueCounterStore)).toBeUndefined();
  });
  it('takes a count', async () => {
    const { createCueCounterStore } = await import('./stores');
    const store = createCueCounterStore();
    store.set(42);
    expect(get(store)).toBe(42);
    store.set(43);
    expect(get(store)).toBe(43);
  });
  it('ignores what is not a count, before and after one has loaded', async () => {
    const { createCueCounterStore } = await import('./stores');
    const store = createCueCounterStore();
    const notCounts = [undefined, null, '48213', 0, -1, 1.5, NaN];
    for (const value of notCounts) store.set(value);
    expect(get(store)).toBeUndefined();
    store.set(42);
    for (const value of notCounts) store.set(value);
    expect(get(store)).toBe(42);
  });
});
