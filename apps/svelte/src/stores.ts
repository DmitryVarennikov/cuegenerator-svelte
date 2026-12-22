import { writable } from 'svelte/store';
import type { CueState } from './types';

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

// undefined until a real count has loaded, and when none can be: the counter is not shown then
export const apiCueCounterStore = writable<number | undefined>(undefined);
