export type Track = { track: number; performer: string; title: string; time: string };
export type TrackList = Array<Track>;
// a parsed track line; hasTime tells a line without a time from a line at 0:00 (both get time "00:00:00"),
// timeInBrackets marks a time taken from the end of the line in brackets: "Title (4:38)", "Title [4:38]",
// line is the 0-based index of the line it came from in the pasted tracklist, blank lines counted
export type ParsedTrack = Track & { hasTime: boolean; timeInBrackets: boolean; line: number };
export type ParsedTrackList = Array<ParsedTrack>;
export type TimeEntry = { mn: number; sc: number; fr: number };
export type Timings = Array<TimeEntry>;

export type CueProps = {
  performer: string;
  title: string;
  fileName: string;
  fileType: string;
  trackList: string;
  regionsList: string;
};

export type TimingWarning = 'none' | 'missing' | 'partial' | 'backwards';
export type TimingsSource = 'tracklist' | 'timingsBox' | 'none';
export type CueDiagnostics = {
  timingWarning: TimingWarning;
  durationsConverted: boolean;
  timingsSource: TimingsSource;
};

// where a track of the cue comes from and where it is written: `sourceLine` indexes `trackList.split('\n')`
// (blank lines counted), `cueStartLine` and `cueEndLine` (both 0-based, inclusive) index `cue.split('\n')`
// and span the track's TRACK block; `time` is its start time as the cue writes it (MM:SS:FF)
export type CueTrackSpan = {
  track: number;
  time: string;
  sourceLine: number;
  cueStartLine: number;
  cueEndLine: number;
};
