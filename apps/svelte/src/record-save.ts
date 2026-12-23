import type { CueState } from './types';
import { buildCounterPayload, createCounterPoster, isSameCue, type SaveAction, type SaveMeta } from './save';

export type { SaveAction };

export type SaveRecorderDeps = {
  /** Posts a cue at most once (`createCounterPoster`): one instance for both actions, so they share its guards. */
  postOnce: ReturnType<typeof createCounterPoster>;
  postCounter: (payload: ReturnType<typeof buildCounterPayload>) => Promise<number | undefined>;
  meta: () => SaveMeta;
  logSaved: (action: SaveAction) => void;
  lastSaved: () => CueState | undefined;
  remember: (cueState: CueState) => void;
  showCounter: (counter: number | undefined) => void;
};

/**
 * Records a save of the cue, after it was downloaded or copied: logs the action, keeps the cue as the last one (unless
 * it is that one already), and posts it to the counter through the shared once-only poster: an identical cue posted
 * already, or in flight, is not posted again, whichever button saved it. The body names the button (`saveSource`),
 * but the once-only guard goes by the cue text alone: a Copy right after a Download of the same cue (or the other way
 * round) is not posted, so only the first save of a cue tells which button made it.
 */
export function createSaveRecorder(deps: SaveRecorderDeps) {
  return async (cueState: CueState, action: SaveAction): Promise<void> => {
    deps.logSaved(action);
    if (!isSameCue(cueState, deps.lastSaved())) deps.remember(cueState);
    const counter = await deps.postOnce(cueState.output.cue, () =>
      deps.postCounter(buildCounterPayload(cueState, deps.meta(), action))
    );
    // the counter store shows it only when it is a count
    deps.showCounter(counter);
  };
}

type ClipboardWriter = Pick<Clipboard, 'writeText'>;

const defaultClipboard = (): ClipboardWriter | undefined =>
  typeof navigator !== 'undefined' ? navigator.clipboard : undefined;

/**
 * Puts the text on the clipboard; true when it is there. False, never a throw, when it cannot be: no Clipboard API
 * (an insecure context, an old browser) or a refused write (no permission, the document not focused).
 */
export async function copyText(
  text: string,
  getClipboard: () => ClipboardWriter | undefined = defaultClipboard
): Promise<boolean> {
  try {
    const clipboard = getClipboard();
    if (!clipboard?.writeText) return false;
    await clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * Copies the cue, and records the copy as a save only when the cue reached the clipboard: a failed copy posts, logs
 * and remembers nothing. `copied` comes as soon as the clipboard answers, so the page can confirm it at once; `saved`
 * settles once the save is recorded (its post answered).
 */
export async function copyCue(
  cueState: CueState,
  record: ReturnType<typeof createSaveRecorder>,
  write: (text: string) => Promise<boolean> = copyText
): Promise<{ copied: boolean; saved: Promise<void> }> {
  if (!(await write(cueState.output.cue))) return { copied: false, saved: Promise.resolve() };
  return { copied: true, saved: record(cueState, 'copy') };
}
