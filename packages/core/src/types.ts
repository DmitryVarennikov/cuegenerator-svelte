export type Track = { track: number; performer: string; title: string; time: string };
export type TrackList = Array<Track>;
// a parsed track line; hasTime tells a line without a time from a line at 0:00 (both get time "00:00:00")
export type ParsedTrack = Track & { hasTime: boolean };
export type ParsedTrackList = Array<ParsedTrack>;
export type TimeEntry = { mn: number; sc: number; fr: number };
export type Timings = Array<TimeEntry>;
