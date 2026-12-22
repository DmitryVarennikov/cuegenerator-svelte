/**
 * A track's start time as the cue writes it (`MM:SS:FF`: minutes, seconds, frames; `CueTrackSpan.time`), for people:
 * `MM:SS`, the frames dropped. Minutes past 59 stay as they are (`112:04`), as in the cue.
 */
export const cueTimeToDisplay = (time: string): string => time.split(':').slice(0, 2).join(':');
