import type { ApiRequest, CueState } from './types';

/** The cue equals the given saved one (only the cue text counts: performer, title and file name are in it). */
export const isSameCue = (cueState: CueState, saved: CueState | undefined): boolean =>
  saved !== undefined && saved.output.cue === cueState.output.cue;

export type SaveMeta = { clientId?: string; appVersion?: string };

export function buildCounterPayload(cueState: CueState, meta: SaveMeta): ApiRequest['postCounter']['payload'] {
  const { diagnostics, ...output } = cueState.output;
  return {
    ...cueState.input,
    ...output,
    ...(meta.clientId ? { clientId: meta.clientId } : {}),
    ...(meta.appVersion ? { appVersion: meta.appVersion } : {}),
    ...(diagnostics ? { diagnostics } : {})
  };
}

// NOTE: exported only for the test purpose
export const lastPostedCueKey = 'lastPostedCue';

const defaultStorage = (): Storage | undefined => (typeof window !== 'undefined' ? window.localStorage : undefined);

/** The last cue the API accepted, kept in the local storage (in memory only when the storage is unavailable). */
export function createLastPostedCue(getStorage: () => Storage | undefined = defaultStorage) {
  let inMemory: string | undefined;
  return {
    get(): string | undefined {
      // a cue set in this session wins: when setItem failed, the storage still holds an older one
      if (inMemory !== undefined) return inMemory;
      try {
        return getStorage()?.getItem(lastPostedCueKey) ?? undefined;
      } catch {
        return undefined;
      }
    },
    set(cue: string) {
      inMemory = cue;
      try {
        getStorage()?.setItem(lastPostedCueKey, cue);
      } catch {
        // keep it in memory only
      }
    }
  };
}

/**
 * Posts a saved cue to the counter at most once: a cue equal to the last one the API accepted is not posted again,
 * nor is any cue while a post is still in flight (e.g. a double click). A failed post is not recorded,
 * so saving the same cue again retries it.
 */
export function createCounterPoster(lastPosted: ReturnType<typeof createLastPostedCue> = createLastPostedCue()) {
  let inFlight = false;
  return async (cue: string, post: () => Promise<number | undefined>): Promise<number | undefined> => {
    if (inFlight || lastPosted.get() === cue) return undefined;
    inFlight = true;
    try {
      const counter = await post();
      if (typeof counter === 'number') lastPosted.set(cue);
      return counter;
    } finally {
      inFlight = false;
    }
  };
}
