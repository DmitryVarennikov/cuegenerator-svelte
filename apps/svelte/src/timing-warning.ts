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
