import { describe, it, expect, vi } from 'vitest';
import { createTimingWarningTracker } from './timing-warning';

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
