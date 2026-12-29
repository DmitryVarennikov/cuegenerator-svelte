import type { ParsedTrackList, TimingWarning } from './types';

const FRAMES_PER_SECOND = 75;
// most tracks are shorter than this; a list with longer times is more likely to be start times, unless it passes both
// limits below: lengths jump up and down, start times rarely drop (a typo, the next disc)
const LONG_TRACK_SECONDS = 15 * 60;
// the largest share of the times that may be long tracks
const MAX_LONG_TRACK_SHARE = 0.5;
// the largest share of the steps between neighbouring tracks that may go backwards in start times; lengths have more
const MAX_START_TIME_BACKWARD_STEP_SHARE = 0.25;

// "mm:ss:ff" (minutes may go past 99) to frames
const toFrames = (time: string): number => {
  const [mn, sc, fr] = time.split(':').map(Number);
  return (mn * 60 + sc) * FRAMES_PER_SECOND + fr;
};

const countBackwardSteps = (frames: number[]) => frames.filter((value, i) => i > 0 && value < frames[i - 1]).length;

/**
 * Whether the times of a track list are track lengths rather than start times:
 * (a) every line has a time and the list goes backwards: at least once when all times are under 15:00; when some are
 *     15:00 or more, in more than a quarter of the steps between neighbouring tracks, and at most half of the times
 *     may be that long; or
 * (b) every line ends with a time in brackets: "Title (4:38)", "Title [4:38]".
 * Never for fewer than 2 tracks, and never when a time is 0:00: a track length is never 0:00
 * (that also rules out a line without a time, which gets 0:00).
 */
export const looksLikeTrackLengths = (tracks: ParsedTrackList): boolean => {
  const frames = tracks.map((track) => toFrames(track.time));
  if (tracks.length < 2 || frames.some((value) => value === 0)) return false;
  if (tracks.every((track) => track.timeInBrackets)) return true;

  const backwardSteps = countBackwardSteps(frames);
  const longTracks = frames.filter((value) => value >= LONG_TRACK_SECONDS * FRAMES_PER_SECOND).length;
  if (longTracks === 0) return backwardSteps > 0;

  return (
    longTracks / frames.length <= MAX_LONG_TRACK_SHARE &&
    backwardSteps / (frames.length - 1) > MAX_START_TIME_BACKWARD_STEP_SHARE
  );
};

/**
 * Track lengths ("mm:ss:ff") to start times: the first track starts at 0,
 * every next one where the tracks before it end. The last length is unused; frames are dropped.
 */
export const lengthsToStartTimes = (lengths: string[]): string[] => {
  let start = 0;
  return lengths.map((length) => {
    const time = `${String(Math.floor(start / 60)).padStart(2, '0')}:${String(start % 60).padStart(2, '0')}:00`;
    start += Math.floor(toFrames(length) / FRAMES_PER_SECOND);
    return time;
  });
};

/**
 * Checks the final start times ("mm:ss:ff") of a cue with 2 tracks or more:
 * every track at 0 is 'missing', a later track at 0 is 'partial', a time earlier than the one before is 'backwards'.
 */
export const timingWarning = (times: string[]): TimingWarning => {
  if (times.length < 2) return 'none';

  const frames = times.map(toFrames);
  if (frames.every((value) => value === 0)) return 'missing';
  if (frames.some((value, i) => i > 0 && value === 0)) return 'partial';
  if (countBackwardSteps(frames) > 0) return 'backwards';
  return 'none';
};
