import { revealScrollTop } from './cue-view';

/**
 * A reveal: one of the two linked boxes (the cue, the tracklist) scrolling an item lit on the other side into its view,
 * by the shortest scroll of its own box (never the page). One module for both, so they judge alike.
 */

/** What a reveal reads and moves of its box (an element that scrolls). */
export type ScrollBox = Pick<HTMLElement, 'scrollTop' | 'clientHeight' | 'scrollHeight' | 'scrollTo'>;

/** Without `scrollend`, a reveal's scroll is taken as over once no scroll event has come for this long. */
export const REVEAL_QUIET_MS = 150;
/**
 * Without `scrollend`, a reveal whose scroll has sent no scroll event yet is taken as over after this long (a scroll
 * that never starts). Longer than `REVEAL_QUIET_MS`: on a busy main thread the first scroll event can come later than
 * that, and the target dropped before it would bring back the race it is kept for.
 */
export const REVEAL_START_MS = 500;

export type RevealScrollOptions = {
  /** prefers-reduced-motion: the box jumps instead of scrolling smoothly */
  reducedMotion?: () => boolean;
  /** whether the browser tells the box's scroll's end (`scrollend`: not Safari before 26.2) */
  hasScrollEnd?: (box: ScrollBox) => boolean;
  /** the next frame (requestAnimationFrame) */
  frame?: (callback: () => void) => void;
};

const defaultReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const defaultHasScrollEnd = (box: ScrollBox) => 'onscrollend' in box;
const defaultFrame = (callback: () => void) => void requestAnimationFrame(callback);

/**
 * A box's reveals. `reveal` scrolls an item into view; the box's `scroll` and `scrollend` events go to `onscroll` and
 * `onscrollend`, and the user's own input to it (the wheel, a pointer or a touch down, a key) to `userScrolls`.
 *
 * A reveal is measured from where a smooth scroll of an earlier reveal is taking the box, until it gets there, not from
 * the box's scrollTop on the way (which also lags behind the scroll under load): an item in view at that moment would
 * else be left alone, and the scroll still under way would carry it out of view. That target is dropped:
 * - when the user scrolls the box: their scroll wins, and a reveal's scroll still under way stops where the box is
 *   (Chromium would carry on with it after the wheel or a scrollbar click);
 * - when the box moves away from it: a reveal's smooth scroll only ever closes in on its target, so farther from it,
 *   the box was scrolled by someone else;
 * - once the scroll is over. Where the browser tells (`scrollend`): a `scrollend` short of the target may be a replaced
 *   scroll's, with this one still on its way, so the target goes only once the box stays put for two frames (this
 *   scroll cut short by one the box hears no input for: a script, find in page). Without `scrollend`: once the box is
 *   at the target, or no scroll event has come for `REVEAL_QUIET_MS` (or, before the first one, for `REVEAL_START_MS`).
 */
export function createRevealScroll(getBox: () => ScrollBox | undefined, options: RevealScrollOptions = {}) {
  const { reducedMotion = defaultReducedMotion, hasScrollEnd = defaultHasScrollEnd, frame = defaultFrame } = options;
  /** where a reveal's smooth scroll is taking the box (within its scroll range), until it gets there */
  let heading: number | undefined;
  // how far the box was from `heading` at its last scroll (counted from the first scroll on: the box's scrollTop lags,
  // and a scroll replaced in another direction may still move it on for a frame)
  let toGo = Infinity;
  let quiet: ReturnType<typeof setTimeout> | undefined;

  const arrive = () => {
    heading = undefined;
    clearTimeout(quiet);
    quiet = undefined;
  };
  // without scrollend: the scroll is over once no scroll event comes for `ms`
  const waitForQuiet = (ms: number) => {
    clearTimeout(quiet);
    quiet = setTimeout(arrive, ms);
  };

  /** The scrollTop the box shows, or is on its way to: what is in view is judged from there. */
  const viewTop = (box: ScrollBox): number => heading ?? box.scrollTop;

  return {
    /** Where a reveal's scroll is going, or undefined when none is under way. */
    get heading() {
      return heading;
    },
    viewTop,
    /**
     * Brings an item into view, by the shortest scroll; nothing when it is in view, or will be once the box gets where
     * it is going. `item.top` is measured from the top of the box's content; `inset` is what the box keeps clear.
     */
    reveal(item: { top: number; height: number }, inset?: { top: number; bottom: number }) {
      const box = getBox();
      if (!box) return;
      const top = revealScrollTop({ scrollTop: viewTop(box), clientHeight: box.clientHeight }, item, inset);
      if (top === undefined) return;
      const target = Math.max(0, Math.min(top, box.scrollHeight - box.clientHeight));
      // under a pixel away there is nothing to animate (and no scroll, so no end): an instant scroll still ends any
      // smooth one under way
      const smooth = !reducedMotion() && Math.abs(target - box.scrollTop) >= 1;
      arrive();
      heading = smooth ? target : undefined;
      toGo = Infinity;
      if (smooth && !hasScrollEnd(box)) waitForQuiet(REVEAL_START_MS);
      box.scrollTo({ top: target, behavior: smooth ? 'smooth' : 'instant' });
    },
    onscroll() {
      const box = getBox();
      if (heading === undefined || !box) return;
      const left = Math.abs(box.scrollTop - heading);
      if (left > toGo + 1) return arrive();
      toGo = left;
      if (hasScrollEnd(box)) return;
      if (left < 1) arrive();
      else waitForQuiet(REVEAL_QUIET_MS);
    },
    onscrollend() {
      const box = getBox();
      const target = heading;
      if (target === undefined || !box) return;
      const at = box.scrollTop;
      if (Math.abs(at - target) < 1) return arrive();
      frame(() =>
        frame(() => {
          if (heading === target && box.scrollTop === at) arrive();
        })
      );
    },
    /** The user scrolls the box (the wheel, a key, the scrollbar, a touch): a reveal's scroll still under way stops. */
    userScrolls() {
      const box = getBox();
      if (heading === undefined || !box) return;
      arrive();
      box.scrollTo({ top: box.scrollTop, behavior: 'instant' });
    },
    /**
     * A key the browser scrolls the box by while a reveal's scroll is under way: the reveal ends at once at its target
     * (the box jumps there), so the key's scroll goes on from there, not from where the reveal's scroll was on the way.
     */
    finish() {
      const box = getBox();
      const target = heading;
      if (target === undefined || !box) return;
      arrive();
      box.scrollTo({ top: target, behavior: 'instant' });
    }
  };
}

/**
 * Whether a box reveals what is lit now: only when what is lit changed in the same update as a new request (`request`
 * bumped by each interaction on the other side). What is lit changing for any other reason (a hover ending, a paste)
 * leaves the box where the user put it. `lit` is what is lit, and anything that can change what it means (`tracks`:
 * after an edit the same index can be another track), each compared by identity.
 */
export function createRevealGate() {
  let handled = 0;
  let settled: readonly unknown[] = [];
  return (request: number, lit: readonly unknown[]): boolean => {
    const go = request !== handled && lit.some((value, i) => value !== settled[i]);
    handled = request;
    settled = lit;
    return go;
  };
}
