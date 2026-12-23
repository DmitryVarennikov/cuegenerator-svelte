/**
 * A track's start time as the cue writes it (`MM:SS:FF`: minutes, seconds, frames; `CueTrackSpan.time`), for people:
 * `MM:SS`, the frames dropped. Minutes past 59 stay as they are (`112:04`), as in the cue.
 */
export const cueTimeToDisplay = (time: string): string => time.split(':').slice(0, 2).join(':');

/** A track's number as the cue writes it after TRACK: two digits at least (`03`, `12`, `104`). */
export const cueTrackNumber = (track: number): string => (track < 10 ? '0' + track : String(track));
