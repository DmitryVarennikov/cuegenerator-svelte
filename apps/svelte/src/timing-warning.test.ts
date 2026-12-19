import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { createShownTimingWarning, createTimingWarningTracker, timingWarningDelayMs } from './timing-warning';

describe('createTimingWarningTracker', () => {
  it('does not report when there is no warning', () => {
    const onShown = vi.fn();
    const track = createTimingWarningTracker(onShown);
    track('none');
    track('none');
    expect(onShown).not.toHaveBeenCalled();
  });
  it('reports a warning once while it stays the same (e.g. on each keystroke)', () => {
    const onShown = vi.fn();
    const track = createTimingWarningTracker(onShown);
    track('missing');
    track('missing');
    track('missing');
    expect(onShown).toHaveBeenCalledTimes(1);
    expect(onShown).toHaveBeenCalledWith('missing');
  });
  it('reports each change to another warning type, but not the change back to none', () => {
    const onShown = vi.fn();
    const track = createTimingWarningTracker(onShown);
    track('missing');
    track('partial');
    track('none');
    track('backwards');
    expect(onShown.mock.calls).toEqual([['missing'], ['partial'], ['backwards']]);
  });
  it('reports a warning again when it comes back after it was gone', () => {
    const onShown = vi.fn();
    const track = createTimingWarningTracker(onShown);
    track('partial');
    track('none');
    track('partial');
    expect(onShown).toHaveBeenCalledTimes(2);
  });
});

describe('createShownTimingWarning', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows a warning only once it has stayed for the delay', () => {
    const onShow = vi.fn();
    const shown = createShownTimingWarning(onShow);
    shown.update('missing');
    vi.advanceTimersByTime(timingWarningDelayMs - 1);
    expect(onShow).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onShow).toHaveBeenCalledWith('missing');
  });
  it('never shows a transient warning, e.g. a tracklist pasted before its timings', () => {
    const onShow = vi.fn();
    const shown = createShownTimingWarning(onShow);
    shown.update('missing');
    vi.advanceTimersByTime(500);
    shown.update('none');
    vi.advanceTimersByTime(timingWarningDelayMs * 5);
    expect(onShow).not.toHaveBeenCalled();
  });
  it('restarts the delay while the warning keeps changing (typing lines by hand)', () => {
    const onShow = vi.fn();
    const shown = createShownTimingWarning(onShow);
    shown.update('partial');
    vi.advanceTimersByTime(600);
    shown.update('missing');
    vi.advanceTimersByTime(600);
    shown.update('partial');
    vi.advanceTimersByTime(600);
    expect(onShow).not.toHaveBeenCalled();
    vi.advanceTimersByTime(400);
    expect(onShow.mock.calls).toEqual([['partial']]);
  });
  it('clears a shown warning at once', () => {
    const onShow = vi.fn();
    const shown = createShownTimingWarning(onShow);
    shown.update('missing');
    vi.advanceTimersByTime(timingWarningDelayMs);
    shown.update('none');
    expect(onShow.mock.calls).toEqual([['missing'], ['none']]);
  });
  it('keeps showing the current warning while the same warning comes in again', () => {
    const onShow = vi.fn();
    const shown = createShownTimingWarning(onShow);
    shown.update('missing');
    vi.advanceTimersByTime(timingWarningDelayMs);
    shown.update('missing');
    vi.advanceTimersByTime(timingWarningDelayMs);
    expect(onShow).toHaveBeenCalledTimes(1);
  });
  it('keeps the current warning until a different one has stayed for the delay', () => {
    const onShow = vi.fn();
    const shown = createShownTimingWarning(onShow);
    shown.update('missing');
    vi.advanceTimersByTime(timingWarningDelayMs);
    shown.update('partial');
    vi.advanceTimersByTime(timingWarningDelayMs - 1);
    expect(onShow.mock.calls).toEqual([['missing']]);
    vi.advanceTimersByTime(1);
    expect(onShow.mock.calls).toEqual([['missing'], ['partial']]);
  });
  it('drops a pending warning when destroyed', () => {
    const onShow = vi.fn();
    const shown = createShownTimingWarning(onShow);
    shown.update('backwards');
    shown.destroy();
    vi.advanceTimersByTime(timingWarningDelayMs);
    expect(onShow).not.toHaveBeenCalled();
  });
  it('with the tracker, logs each shown warning once, not every transient one', () => {
    const logged = vi.fn();
    const track = createTimingWarningTracker(logged);
    const shown = createShownTimingWarning(track);
    for (const warning of ['missing', 'partial', 'missing', 'partial', 'partial'] as const) {
      shown.update(warning);
      vi.advanceTimersByTime(300);
    }
    vi.advanceTimersByTime(timingWarningDelayMs);
    shown.update('none');
    expect(logged.mock.calls).toEqual([['partial']]);
  });
});
