import type { CueTrackSpan } from '@cuegenerator-v2/core';

/**
 * A cue time (`MM:SS:FF`, minutes:seconds:frames, as core writes it) for people: `MM:SS`, frames dropped. Minutes past
 * 59 stay as they are (`112:04`), as in the cue.
 */
export const formatCueTime = (time: string): string => time.split(':').slice(0, 2).join(':');

/**
 * The output header's summary of the cue's tracks, from core's track spans: "5 tracks · last at 23:55", "1 track", or
 * '' when there is none.
 */
export function trackSummary(tracks: readonly Pick<CueTrackSpan, 'time'>[]): string {
  if (tracks.length === 0) return '';
  if (tracks.length === 1) return '1 track';
  return `${tracks.length} tracks · last at ${formatCueTime(tracks[tracks.length - 1].time)}`;
}
