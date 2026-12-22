import type { ParsedTrackList, Timings, TimeEntry, TrackList } from './types';
import { adobeAudition, audacity, soundforge, standard, winampNero } from './timing-parsers';

export class ParserHelper {
  // that's how we tell performer and title apart, in this order of priority:
  // a hyphen anywhere in the line wins over an em dash before it ("01 — 05:00 Artist - Title")
  private titlePerformerSeparators = [
    ' - ', // 45 hyphen-minus
    ' — ', // 8212 em dash
    ' – ', // 8211 en dash
    ' ― ', // 8213 horizontal bar
  ];
  /** The separator a line splits at, or undefined when it has none */
  findSeparator(value: string) {
    return this.titlePerformerSeparators.filter((candidate) => value.indexOf(candidate) !== -1)[0];
  }

  splitTitlePerformer(value: string) {
    const separator = this.findSeparator(value);

    // if string can't be split then we get just a title (performer assumed to be the global one)
    if (!separator) {
      return { performer: '', title: value.trim() };
    }

    const [performer, ...title] = value.split(separator);
    return {
      performer: performer.trim(),
      title: title.join(' ').trim(),
    };
  }

  /**
   * Whether the line starts with a time, optionally after a track number or in brackets:
   * "02:41 Title", "[08:45] Title", "01.[18:02] Title"
   */
  startsWithTime(value: string) {
    return /^(?:\d{1,3}[.)]?\s*)?[[(]?(?:\d{1,3}:)?\d{1,4}:\d{2}/.test(value.trim());
  }

  /**
   * Take a time off the end of the line: "Title 3:30", "Title (3:30)", "Title [1:03:30]", "Title - 3:30".
   * The brackets and a separator left dangling in front of the time go together with it.
   * `bracketed` tells "Title (3:30)" and "Title [3:30]" apart from "Title 3:30".
   */
  separateTrailingTime(value: string) {
    const line = value.trim();
    // no leading `.*` or `\s+` in these patterns: they would backtrack quadratically on long runs of spaces
    const matches = line.match(
      /(?:\(((?:\d{1,3}:)?\d{1,4}:\d{2})\)|\[((?:\d{1,3}:)?\d{1,4}:\d{2})\]|((?:\d{1,3}:)?\d{1,4}:\d{2}))$/
    );
    const before = matches ? line.slice(0, matches.index) : '';
    // a bare time has to stand apart from the word before it
    if (!matches || (matches[3] && /\S$/.test(before))) {
      return { time: '', residue: line, bracketed: false };
    }

    let residue = before.trim();
    if (/\s[-—―–]$/.test(residue)) {
      residue = residue.slice(0, -1).trim();
    }

    return {
      time: matches[1] || matches[2] || matches[3],
      residue,
      bracketed: !matches[3],
    };
  }

  /**
   * Take a time off the start of the value: "3:30 Title", "[3:30] Title", "(3:30) Title".
   * A bare time has to stand apart from the word after it: "3:30Title" keeps it.
   */
  separateLeadingTime(value: string) {
    const line = value.trim();
    const matches = line.match(
      /^(?:\(((?:\d{1,3}:)?\d{1,4}:\d{2})\)|\[((?:\d{1,3}:)?\d{1,4}:\d{2})\]|((?:\d{1,3}:)?\d{1,4}:\d{2})(?!\S))/
    );
    if (!matches) {
      return { time: '', residue: line };
    }
    return { time: matches[1] || matches[2] || matches[3], residue: line.slice(matches[0].length).trim() };
  }

  /**
   * Take the first time standing alone in brackets out of the middle of the value:
   * "Title (5:00) [Label]" -> "Title [Label]"; "Title (12:30 Mix)" keeps its time.
   */
  separateBracketedTime(value: string) {
    const matches = value.match(/\(((?:\d{1,3}:)?\d{1,4}:\d{2})\)|\[((?:\d{1,3}:)?\d{1,4}:\d{2})\]/);
    if (!matches) {
      return { time: '', residue: value };
    }
    const at = matches.index as number;
    const residue = `${value.slice(0, at).trim()} ${value.slice(at + matches[0].length).trim()}`.trim();
    return { time: matches[1] || matches[2], residue };
  }

  separateTime(value: string) {
    let time = '';
    let residue: string;

    // ask to increase minutes up to 9999 referred to the "h:m" not "h:m:f" format
    // but I still increased "h:m:f" up to 999 hours just in case
    // https://github.com/dVaffection/cuegenerator/issues/14

    //                          01.     9999:53 | 999:02:28
    const pattern = /(?:\d{2}\.)?\[?((?:\d{1,3}:)?\d{1,4}:\d{2})\]?.*/i;
    const matches = value.match(pattern);

    if (matches && matches[1]) {
      time = matches[1].trim();
      // the space in front of the time goes with it: "#1 00:00 Song" -> "#1 Song"
      const at = value.indexOf(time);
      residue = (value.slice(0, at).replace(/\s$/, '') + value.slice(at + time.length)).trim();
    } else {
      residue = value.trim();
    }

    return {
      time: time,
      residue: residue,
    };
  }

  /**
   * Accept time in format either hr:mn:sc or mn:sc
   *
   * @param {String}
   * @returns mn:sc:fr
   */
  castTime(value: string) {
    let castTime = '00:00:00';
    value = value.trim();

    const pattern = /^\d{1,4}:\d{2}:\d{2}$/;
    const matches = value.match(pattern);
    if (matches) {
      const times = value.split(':');
      const hrParsed = parseInt(times[0], 10);
      const mnParsed = parseInt(times[1], 10);
      const sc = times[2].padStart(2, '0');
      const mn = String(hrParsed * 60 + mnParsed).padStart(2, '0');
      castTime = mn + ':' + sc + ':00';
    } else {
      const pattern = /(^\d{1,4}):(\d{2})$/;
      const matches = value.match(pattern);
      if (matches) {
        const mn = matches[1].padStart(2, '0');
        const sc = matches[2].padStart(2, '0');
        castTime = `${mn}:${sc}:00`;
      }
    }

    return castTime;
  }

  /**
   * Take a bracket left over from a time and a track number off the start of the value:
   * "] 01. Song", "08) Song", "01 — Artist" (-> "— Artist").
   * A bare number ("04 Song") is taken only with `bareNumbering`: on its own it may be part of a name ("50 Cent").
   */
  cleanOffTime(value: string, bareNumbering = false) {
    const pattern = bareNumbering
      ? /^(?:\]? )?(?:\d{2}(?:\)\.?|\.) |\d{2} (?=[-—–―] )|\d{1,3} )?(.*)$/
      : /^(?:\]? )?(?:\d{2}(?:\)\.?|\.) |\d{2} (?=[-—–―] ))?(.*)$/;
    const matches = value.match(pattern);

    if (matches && matches[1]) {
      value = matches[1];
    }

    return value;
  }

  /**
   * The number the value opens with when only a space follows it, as written ("04"),
   * the one `cleanOffTime` takes with `bareNumbering`
   */
  leadingBareNumber(value: string): string | undefined {
    const matches = value.match(/^(?:\]? )?(\d{1,3}) (?![-—–―] )./);
    return matches ? matches[1] : undefined;
  }

  /**
   * For each track line, whether the bare number it opens with (see `leadingBareNumber`; `undefined` for none)
   * is its track number: a zero-padded one ("01", "007") always, any other only in a numbered tracklist.
   * The paste is a numbered tracklist when both
   * - at least 75% of its lines, and at least 2, open with a bare number, and
   * - at least 2/3 of those numbers, in line order, are in sequence: 1 to 3 above the last number in sequence
   *   (a skipped track or two), or a restart at 0 or 1 (disc 2). Until there is one, a number is in sequence
   *   when the next number is 1 to 3 above it. One out of sequence ("50 Cent" in a list) is passed over.
   * Otherwise the number is part of the name: "50 Cent - …", "0:00 2 Unlimited - …\n3:00 Eminem - …".
   */
  trackNumbering(numbers: Array<string | undefined>): boolean[] {
    const written = numbers.filter((n): n is string => n !== undefined).map((n) => parseInt(n, 10));
    const stepsUp = (from: number, to: number) => to - from >= 1 && to - from <= 3;

    let last: number | undefined;
    let inSequence = 0;
    written.forEach((n, i) => {
      const fits = last === undefined ? stepsUp(n, written[i + 1]) : n <= 1 || stepsUp(last, n);
      if (fits) {
        last = n;
        inSequence += 1;
      }
    });

    const covering = written.length >= 2 && written.length * 4 >= numbers.length * 3;
    const numbered = covering && inSequence * 3 >= written.length * 2;
    return numbers.map((n) => n !== undefined && (numbered || /^0\d/.test(n)));
  }

  removeEmptyBrackets(value: string) {
    return value.replace(/\(\s*\)|\[\s*\]/g, '').trim();
  }

  // "1. ", "1) ", "123. "
  removeNumbering(value: string) {
    return value.replace(/^\d{1,3}[.)]\s+/, '');
  }

  removeDoubleQuotes(value: string) {
    return value.replace(/"/g, '');
  }

  replaceDoubleQuotes(value: string) {
    return value.replace(/"/g, "'");
  }
}

export class Parser {
  static readonly regionsListParsers = [adobeAudition, audacity, soundforge, winampNero, standard];

  constructor(readonly helper: ParserHelper) {}

  parsePerformer(v: string): string {
    return v.trim();
  }
  parseTitle(v: string): string {
    return v.trim();
  }
  parseFileName(v: string): string {
    return v.trim();
  }
  parseTrackList(value: string): TrackList {
    return this.parseTracks(value).map(({ track, performer, title, time }) => ({ track, performer, title, time }));
  }

  /**
   * Same as parseTrackList, but also tells whether a line had a time at all
   * (a line without one gets "00:00:00" just like a line at 0:00)
   * and whether that time was a bracketed one at the end of the line ("Title (4:38)").
   * `line` is the index of the line in `value.split('\n')`: blank lines are skipped but counted.
   */
  parseTracks(value: string): ParsedTrackList {
    const { helper } = this;
    const lines = value
      .split('\n')
      .map((row, line) => ({ row: row.trim(), line }))
      .filter(({ row }) => row.length)
      .map(({ row, line }) => ({ ...this.parseTrackLine(row), line }));

    // "01 Artist - Title": a bare number in front is the track number when zero-padded or in a numbered tracklist,
    // otherwise it belongs to the name ("50 Cent - In Da Club")
    const bareNumbering = helper.trackNumbering(lines.map(({ lead }) => helper.leadingBareNumber(lead)));

    return lines.map(({ lead, titleRest, hasPerformer, ...line }, i) => {
      // trimmed: "01. [00:00] Song" leaves " Song" once the brackets and the numbering are gone
      const name = helper.removeNumbering(helper.cleanOffTime(lead, bareNumbering[i]).trim());
      return {
        track: i + 1,
        performer: helper.replaceDoubleQuotes(hasPerformer ? name : ''),
        title: helper.replaceDoubleQuotes(hasPerformer ? titleRest : name),
        ...line,
      };
    });
  }

  /** One line, short of taking the numbering off the start of `lead`: that depends on the other lines */
  private parseTrackLine(row: string) {
    const { helper } = this;
    let rest = row;
    let trailingTime = '';
    let trailingInBrackets = false;

    // a time at the start of the line has precedence over a time at its end
    if (!helper.startsWithTime(row)) {
      const trailing = helper.separateTrailingTime(row);
      // a range "0:00 - 4:38" ends in two times: the first one is where the track starts
      const range = helper.separateTrailingTime(trailing.residue);
      trailingTime = range.time || trailing.time;
      trailingInBrackets = !range.time && trailing.bracketed;
      rest = range.time ? range.residue : trailing.residue;
    }

    let performerTitle = helper.splitTitlePerformer(rest);
    // a time in the first part of the line is the start time: the one at the end counts only when it is the only time
    let timeLead = helper.separateTime(performerTitle.performer || performerTitle.title);
    let startTime = timeLead.time;
    let titleRest = performerTitle.title;

    if (!startTime && performerTitle.performer) {
      // "01 – 00:00 Artist – Title": the start time opens the part after the separator
      const separator = helper.findSeparator(rest) as string;
      const afterSeparator = helper.separateLeadingTime(rest.slice(rest.indexOf(separator) + separator.length));
      startTime = afterSeparator.time;

      if (startTime && /^#?\d{1,3}[.)]?$/.test(performerTitle.performer)) {
        // only a track number before it: what follows the time is the whole track
        performerTitle = helper.splitTitlePerformer(afterSeparator.residue);
        timeLead = { time: '', residue: performerTitle.performer || performerTitle.title };
        titleRest = performerTitle.title;
      } else if (startTime) {
        titleRest = helper.separateLeadingTime(performerTitle.title).residue;
      } else if (separator === ' – ' || separator === ' ― ') {
        // origin/main never split at these, so it read "Artist – Title (5:00) [Label]" at 5:00
        const bracketed = helper.separateBracketedTime(performerTitle.title);
        startTime = bracketed.time;
        titleRest = bracketed.residue;
      }
    }

    const rawTime = startTime || trailingTime;

    return {
      // the performer, or the title when the line has no separator
      lead: helper.removeEmptyBrackets(timeLead.residue),
      titleRest,
      hasPerformer: performerTitle.performer !== '',
      time: helper.castTime(rawTime),
      hasTime: rawTime !== '',
      // only when the bracketed time at the end is the one in use: "#1 00:00 Song (4:38)" starts at 00:00
      timeInBrackets: !startTime && trailingInBrackets,
    };
  }

  parseTimings(value: string): Timings {
    const contents = value.split('\n');

    // define a parser
    let regionsListParser: (typeof Parser.regionsListParsers)[0] | undefined;
    for (const parser of Parser.regionsListParsers) {
      const timeEntry = parser(contents[0]);
      if (timeEntry) {
        regionsListParser = parser;
        break;
      }
    }

    if (regionsListParser === undefined) return [];

    // apply the parser for every line
    return contents
      .map((row) => regionsListParser!(row))
      .filter((timeEntry): timeEntry is TimeEntry => timeEntry !== undefined);
  }
}
