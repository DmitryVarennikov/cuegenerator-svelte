import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  REVEAL_QUIET_MS,
  REVEAL_START_MS,
  createRevealGate,
  createRevealScroll,
  type ScrollBox
} from './reveal-scroll';

/** A box 100px tall over 1000px of content, at `scrollTop`; scrollTo records each call (and jumps when instant). */
function fakeBox(scrollTop = 0) {
  const calls: ScrollToOptions[] = [];
  const box = {
    scrollTop,
    clientHeight: 100,
    scrollHeight: 1000,
    scrollTo(options: ScrollToOptions) {
      calls.push(options);
      if (options.behavior === 'instant') box.scrollTop = options.top ?? box.scrollTop;
    }
  };
  return { box: box as typeof box & ScrollBox, calls };
}

/** A reveal on a fake box; `frames` runs the frames asked for so far. */
function setup({ scrollEnd = true, reducedMotion = false, scrollTop = 0 } = {}) {
  const { box, calls } = fakeBox(scrollTop);
  let pending: (() => void)[] = [];
  const frames = () => {
    const run = pending;
    pending = [];
    run.forEach(callback => callback());
  };
  const reveal = createRevealScroll(() => box, {
    reducedMotion: () => reducedMotion,
    hasScrollEnd: () => scrollEnd,
    frame: callback => void pending.push(callback)
  });
  /** the box scrolled (by a smooth scroll's step, or anything else) to `top`, and its scroll event */
  const scrollTo = (top: number) => {
    box.scrollTop = top;
    reveal.onscroll();
  };
  return { box, calls, reveal, frames, scrollTo };
}

const item = (top: number, height = 20) => ({ top, height });

describe('createRevealScroll', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('scrolls an item out of view into it, smoothly, by the shortest scroll', () => {
    const { calls, reveal } = setup();
    reveal.reveal(item(300));
    expect(calls).toEqual([{ top: 220, behavior: 'smooth' }]);
    expect(reveal.heading).toBe(220);
  });

  it('jumps under reduced motion, keeping no target', () => {
    const { box, calls, reveal } = setup({ reducedMotion: true });
    reveal.reveal(item(300));
    expect(calls).toEqual([{ top: 220, behavior: 'instant' }]);
    expect(box.scrollTop).toBe(220);
    expect(reveal.heading).toBeUndefined();
  });

  it('leaves an item in view alone', () => {
    const { calls, reveal } = setup();
    reveal.reveal(item(40));
    expect(calls).toEqual([]);
  });

  it('does nothing without a box', () => {
    const reveal = createRevealScroll(() => undefined, { reducedMotion: () => false, hasScrollEnd: () => true });
    reveal.reveal(item(300));
    reveal.onscroll();
    reveal.onscrollend();
    reveal.userScrolls();
    reveal.finish();
    expect(reveal.heading).toBeUndefined();
  });

  it('measures the next reveal from where its scroll is going, not from where the box is on the way', () => {
    const { calls, reveal, scrollTo } = setup();
    reveal.reveal(item(900));
    expect(reveal.heading).toBe(820);
    scrollTo(300);
    // item at 850: in view at 820, where the box is going, though not at 300, where it is: nothing to do
    reveal.reveal(item(850));
    expect(calls).toHaveLength(1);
    // item at 50: out of view at 820, where the box is going, so it turns back to it
    reveal.reveal(item(50));
    expect(calls.at(-1)).toEqual({ top: 50, behavior: 'smooth' });
    expect(reveal.viewTop({ scrollTop: 300 } as ScrollBox)).toBe(50);
  });

  it('keeps its target within the box’s scroll range', () => {
    const { calls, reveal } = setup();
    // an item taller than the view, at the bottom: its top would be past the end of the range
    reveal.reveal(item(950, 200));
    expect(calls).toEqual([{ top: 900, behavior: 'smooth' }]);
    expect(reveal.heading).toBe(900);
  });

  it('a reveal under a pixel away scrolls instantly and keeps no target', () => {
    const { calls, reveal } = setup({ scrollTop: 219.5 });
    reveal.reveal(item(300));
    expect(calls).toEqual([{ top: 220, behavior: 'instant' }]);
    expect(reveal.heading).toBeUndefined();
  });

  it('drops the target when the box moves away from it (someone else scrolled it)', () => {
    const { reveal, scrollTo } = setup();
    reveal.reveal(item(900));
    scrollTo(100);
    scrollTo(300);
    expect(reveal.heading).toBe(820);
    scrollTo(250);
    expect(reveal.heading).toBeUndefined();
  });

  it('the user’s input stops the reveal where the box is, and drops its target', () => {
    const { box, calls, reveal, scrollTo } = setup();
    reveal.reveal(item(900));
    scrollTo(300);
    reveal.userScrolls();
    expect(calls.at(-1)).toEqual({ top: 300, behavior: 'instant' });
    expect(reveal.heading).toBeUndefined();
    // and nothing more once there is no reveal under way
    reveal.userScrolls();
    expect(calls).toHaveLength(2);
    expect(box.scrollTop).toBe(300);
  });

  it('a key the browser scrolls by finishes the reveal: the box jumps to its target, which it drops', () => {
    const { box, calls, reveal, scrollTo } = setup();
    reveal.reveal(item(900));
    scrollTo(300);
    reveal.finish();
    expect(calls.at(-1)).toEqual({ top: 820, behavior: 'instant' });
    expect(box.scrollTop).toBe(820);
    expect(reveal.heading).toBeUndefined();
    // and nothing more once there is no reveal under way
    reveal.finish();
    expect(calls).toHaveLength(2);
  });

  describe('with scrollend', () => {
    it('drops the target at the scroll’s end on it', () => {
      const { reveal, scrollTo } = setup();
      reveal.reveal(item(300));
      scrollTo(220);
      // at the target, the scroll event alone does not end it: scrollend does
      expect(reveal.heading).toBe(220);
      reveal.onscrollend();
      expect(reveal.heading).toBeUndefined();
    });

    it('a scrollend short of the target (a replaced scroll’s) keeps a newer target while the box moves on', () => {
      const { reveal, frames, scrollTo } = setup();
      reveal.reveal(item(900));
      scrollTo(200);
      reveal.reveal(item(950));
      // the first scroll's end, as the second carries on
      reveal.onscrollend();
      scrollTo(260);
      frames();
      frames();
      expect(reveal.heading).toBe(870);
    });

    it('a scrollend short of the target, the box then still for two frames, ends the reveal there', () => {
      const { reveal, frames, scrollTo } = setup();
      reveal.reveal(item(900));
      scrollTo(400);
      reveal.onscrollend();
      frames();
      expect(reveal.heading).toBe(820);
      frames();
      expect(reveal.heading).toBeUndefined();
    });

    it('a scrollend with no reveal under way does nothing', () => {
      const { reveal, frames } = setup();
      reveal.onscrollend();
      frames();
      expect(reveal.heading).toBeUndefined();
    });

    it('never ends a reveal by a quiet spell', () => {
      const { reveal, scrollTo } = setup();
      reveal.reveal(item(900));
      scrollTo(300);
      vi.advanceTimersByTime(REVEAL_QUIET_MS * 10);
      expect(reveal.heading).toBe(820);
    });
  });

  describe('without scrollend', () => {
    it('keeps the target while the scroll goes on, and measures the next reveal from it', () => {
      const { calls, reveal, scrollTo } = setup({ scrollEnd: false });
      reveal.reveal(item(900));
      for (const top of [100, 200, 300, 400]) {
        vi.advanceTimersByTime(REVEAL_QUIET_MS - 1);
        scrollTo(top);
      }
      expect(reveal.heading).toBe(820);
      reveal.reveal(item(850));
      expect(calls).toHaveLength(1);
    });

    it('ends the reveal once the box is at its target', () => {
      const { reveal, scrollTo } = setup({ scrollEnd: false });
      reveal.reveal(item(900));
      scrollTo(500);
      scrollTo(819.5);
      expect(reveal.heading).toBeUndefined();
    });

    it('ends the reveal once no scroll event has come for a while, counted from the last one', () => {
      const { reveal, scrollTo } = setup({ scrollEnd: false });
      reveal.reveal(item(900));
      vi.advanceTimersByTime(REVEAL_QUIET_MS - 1);
      scrollTo(300);
      vi.advanceTimersByTime(REVEAL_QUIET_MS - 1);
      expect(reveal.heading).toBe(820);
      vi.advanceTimersByTime(1);
      expect(reveal.heading).toBeUndefined();
    });

    it('keeps the target past a quiet spell while the scroll has not started (its first scroll event late, on a busy thread)', () => {
      const { reveal, scrollTo } = setup({ scrollEnd: false });
      reveal.reveal(item(900));
      vi.advanceTimersByTime(200);
      expect(reveal.heading).toBe(820);
      // from the first scroll event on, a quiet spell ends it
      scrollTo(300);
      vi.advanceTimersByTime(REVEAL_QUIET_MS - 1);
      expect(reveal.heading).toBe(820);
      vi.advanceTimersByTime(1);
      expect(reveal.heading).toBeUndefined();
    });

    it('ends a reveal whose scroll never starts, after the start grace', () => {
      const { reveal } = setup({ scrollEnd: false });
      reveal.reveal(item(900));
      vi.advanceTimersByTime(REVEAL_START_MS - 1);
      expect(reveal.heading).toBe(820);
      vi.advanceTimersByTime(1);
      expect(reveal.heading).toBeUndefined();
    });

    it('a newer reveal’s quiet spell is its own: the older one’s timer does not end it', () => {
      const { reveal, scrollTo } = setup({ scrollEnd: false });
      reveal.reveal(item(900));
      vi.advanceTimersByTime(REVEAL_START_MS - 10);
      reveal.reveal(item(950));
      vi.advanceTimersByTime(REVEAL_START_MS - 10);
      expect(reveal.heading).toBe(870);
      scrollTo(100);
      vi.advanceTimersByTime(REVEAL_QUIET_MS);
      expect(reveal.heading).toBeUndefined();
    });

    it('the user’s input still ends the reveal at once', () => {
      const { reveal, scrollTo } = setup({ scrollEnd: false });
      reveal.reveal(item(900));
      scrollTo(300);
      reveal.userScrolls();
      expect(reveal.heading).toBeUndefined();
    });
  });

  it('by default, asks the window for reduced motion, the box for scrollend and the frame of requestAnimationFrame', () => {
    const matchMedia = vi.fn(() => ({ matches: false }));
    const requestAnimationFrame = vi.fn((callback: () => void) => (callback(), 1));
    vi.stubGlobal('window', { matchMedia });
    vi.stubGlobal('requestAnimationFrame', requestAnimationFrame);
    try {
      const { box, calls } = fakeBox();
      const withScrollEnd = Object.assign(box, { onscrollend: null });
      const reveal = createRevealScroll(() => withScrollEnd);
      reveal.reveal(item(300));
      expect(matchMedia).toHaveBeenCalledWith('(prefers-reduced-motion: reduce)');
      expect(calls).toEqual([{ top: 220, behavior: 'smooth' }]);
      // scrollend is known: a quiet spell does not end the reveal, a scrollend still short of it waits two frames
      vi.advanceTimersByTime(REVEAL_QUIET_MS);
      expect(reveal.heading).toBe(220);
      box.scrollTop = 100;
      reveal.onscrollend();
      expect(requestAnimationFrame).toHaveBeenCalledTimes(2);
      expect(reveal.heading).toBeUndefined();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('createRevealGate', () => {
  it('reveals only when what is lit changed with a new request', () => {
    const gate = createRevealGate();
    const tracks = [{}];
    // the first update: no request yet
    expect(gate(0, [1, tracks])).toBe(false);
    // a request, and another track lit
    expect(gate(1, [2, tracks])).toBe(true);
    // a request, the same track lit
    expect(gate(2, [2, tracks])).toBe(false);
    // another track lit, with no request (a hover ending, a paste)
    expect(gate(2, [3, tracks])).toBe(false);
    // a request, the same index but new tracks (an edit)
    expect(gate(3, [3, [{}]])).toBe(true);
  });
});
