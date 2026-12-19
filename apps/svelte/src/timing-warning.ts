import type { TimingWarning } from './types';

/**
 * Calls `onShown` when the shown warning changes to a non-'none' type,
 * so an unchanged warning is not reported again on every keystroke.
 */
export function createTimingWarningTracker(onShown: (warning: Exclude<TimingWarning, 'none'>) => void) {
  let last: TimingWarning = 'none';
  return (warning: TimingWarning) => {
    if (warning === last) return;
    last = warning;
    if (warning !== 'none') onShown(warning);
  };
}

// NOTE: exported only for the test purpose
export const timingWarningDelayMs = 1000;

/**
 * Debounces the warning to show: a warning is shown only once it has stayed for `delayMs`
 * (so transient states while typing or before the Timings box is filled are not shown),
 * and it is cleared at once when the warning goes back to 'none'.
 */
export function createShownTimingWarning(onShow: (warning: TimingWarning) => void, delayMs = timingWarningDelayMs) {
  let shown: TimingWarning = 'none';
  let timer: ReturnType<typeof setTimeout> | undefined;
  const cancel = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  };
  const show = (warning: TimingWarning) => {
    if (warning === shown) return;
    shown = warning;
    onShow(warning);
  };
  return {
    update(warning: TimingWarning) {
      cancel();
      if (warning === 'none' || warning === shown) return show(warning);
      timer = setTimeout(() => {
        timer = undefined;
        show(warning);
      }, delayMs);
    },
    destroy: cancel
  };
}
