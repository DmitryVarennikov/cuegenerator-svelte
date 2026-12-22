import { writable } from 'svelte/store';
import type { CueState } from './types';
import { toCueCount } from './counter';

const browser = typeof window !== 'undefined';
export const cueStore = writable<CueState | undefined>(undefined);
// NOTE: exported only for the test purpose, use `cueHistoryStore` instead
export const cueHistoryKey = 'cueHistory';
export function createCueHistoryStore(stackLimit = 10) {
  let initCueState = [];
  try {
    const stored = browser ? window.localStorage.getItem(cueHistoryKey) : null;
    if (stored) initCueState = JSON.parse(stored);
  } catch {
    // no (readable) local storage: the history lives in memory only
  }

  const { subscribe, update } = writable<Array<CueState>>(initCueState);
  return {
    subscribe: (cb: (cueState: CueState | undefined) => void) =>
      subscribe((stack: Array<CueState>) => {
        cb(stack[0]);
        // store updated value in the local storage
        try {
          if (browser) window.localStorage.setItem(cueHistoryKey, JSON.stringify(stack));
        } catch {
          // e.g. QuotaExceededError: the history lives in memory only
        }
      }),
    set: (cue: CueState) => update(stack => [cue, ...(stack.length > stackLimit ? stack.slice(0, stackLimit) : stack)])
  };
}
export const cueHistoryStore = createCueHistoryStore();

/**
 * The count of cues made: undefined until a real count has loaded, so the counter is not shown before. `set` takes
 * what the API gave and ignores anything that is not a count (a failed call, a string, 0, a negative, a fraction), so
 * the count shown stays as it is.
 */
export function createCueCounterStore() {
  const { subscribe, set } = writable<number | undefined>(undefined);
  return {
    subscribe,
    set: (value: unknown) => {
      const count = toCueCount(value);
      if (count !== undefined) set(count);
    }
  };
}
export const apiCueCounterStore = createCueCounterStore();
