import { Formatter, timeEntryToString } from './formatter';
import { Parser, ParserHelper } from './parser';
import { lengthsToStartTimes, looksLikeTrackLengths, timingWarning } from './timing-analysis';
import type { CueDiagnostics, CueProps, TimingsSource } from './types';

const defaultParser = new Parser(new ParserHelper());
const defaultFormatter = new Formatter();

const noDiagnostics: CueDiagnostics = { timingWarning: 'none', durationsConverted: false, timingsSource: 'none' };

export class CueGenerator {
  constructor(
    readonly parser: Parser,
    readonly formatter: Formatter
  ) {}

  create(props: CueProps): string {
    return this.createWithDiagnostics(props).cue;
  }

  createWithDiagnostics({ performer, title, fileName, fileType, trackList, regionsList }: CueProps): {
    cue: string;
    diagnostics: CueDiagnostics;
  } {
    if (!performer && !title && !fileName && !trackList) return { cue: '', diagnostics: { ...noDiagnostics } };

    const tracks = this.parser.parseTracks(trackList);
    const timings = this.parser.parseTimings(regionsList);

    // the Timings box always wins, even when no line of it could be read (a blank first line, a header):
    // only with an empty box do pasted track lengths become start times
    const durationsConverted = regionsList.trim() === '' && looksLikeTrackLengths(tracks);
    const trackListTimes = tracks.map((track) => track.time);
    const times = (durationsConverted ? lengthsToStartTimes(trackListTimes) : trackListTimes).map((time, i) =>
      timings[i] ? timeEntryToString(timings[i]) : time
    );

    let timingsSource: TimingsSource = 'none';
    if (timings.length > 0) timingsSource = 'timingsBox';
    else if (tracks.some((track) => track.hasTime)) timingsSource = 'tracklist';

    const formattedPerformer = this.formatter.formatPerformer(this.parser.parsePerformer(performer));
    const formattedTitle = this.formatter.formatTitle(this.parser.parseTitle(title));
    const formattedFileName = this.formatter.formatFilename(this.parser.parseFileName(fileName), fileType);
    const formattedTracklist = this.formatter.formatTracklist(
      tracks.map((row, i) => ({ track: row.track, performer: row.performer, title: row.title, time: times[i] })),
      [],
      performer
    );

    return {
      cue: formattedPerformer + formattedTitle + formattedFileName + formattedTracklist,
      diagnostics: { timingWarning: timingWarning(times), durationsConverted, timingsSource },
    };
  }
}

export const cueGeneratorFactory = () => new CueGenerator(defaultParser, defaultFormatter);
