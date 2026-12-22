import { cueTimeToDisplay, type CueTrackSpan } from '@cuegenerator-v2/core';

/**
 * The output header's summary of the cue's tracks, from core's track spans: "5 tracks · last at 23:55", "1 track", or
 * '' when there is none. The time's display form comes from core (`cueTimeToDisplay`): the app only assembles words.
 */
export function trackSummary(tracks: readonly Pick<CueTrackSpan, 'time'>[]): string {
  if (tracks.length === 0) return '';
  if (tracks.length === 1) return '1 track';
  return `${tracks.length} tracks · last at ${cueTimeToDisplay(tracks[tracks.length - 1].time)}`;
}
