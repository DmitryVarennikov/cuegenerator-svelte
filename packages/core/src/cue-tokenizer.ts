export type CueTokenKind = 'keyword' | 'string' | 'time' | 'number' | 'plain';
export type CueToken = { kind: CueTokenKind; text: string };

// the cue commands the generator writes, REM and the file types a FILE line can end with
const keywords = new Set([
  'PERFORMER',
  'TITLE',
  'FILE',
  'TRACK',
  'INDEX',
  'AUDIO',
  'REM',
  'MP3',
  'AAC',
  'AIFF',
  'ALAC',
  'BINARY',
  'FLAC',
  'MOTOROLA',
  'WAVE',
]);

// a run of whitespace, a word or a quote: every character falls in one of them
const pieces = /\s+|[^\s"]+|"/g;

const kindOf = (piece: string): CueTokenKind => {
  if (keywords.has(piece)) return 'keyword';
  if (/^\d+:\d{2}:\d{2}$/.test(piece)) return 'time';
  if (/^\d+$/.test(piece)) return 'number';
  return 'plain';
};

const pushPieces = (tokens: CueToken[], text: string) => {
  for (const [piece] of text.matchAll(pieces)) {
    const kind = kindOf(piece);
    const last = tokens[tokens.length - 1];
    // neighbouring plain pieces (a space and a stray word) make one token
    if (kind === 'plain' && last?.kind === 'plain') last.text += piece;
    else tokens.push({ kind, text: piece });
  }
};

/**
 * One line of a cue split into tokens to colour; joining their texts gives back the line exactly.
 * The quoted value runs from the line's first quote to its last: the global performer, title and file name
 * keep the quotes they were typed with (PERFORMER "Guns "N" Roses"). A single quote on its own is plain.
 */
export const tokenizeCueLine = (line: string): CueToken[] => {
  const tokens: CueToken[] = [];
  const first = line.indexOf('"');
  const last = line.lastIndexOf('"');
  if (first === last) {
    pushPieces(tokens, line);
    return tokens;
  }
  pushPieces(tokens, line.slice(0, first));
  tokens.push({ kind: 'string', text: line.slice(first, last + 1) });
  pushPieces(tokens, line.slice(last + 1));
  return tokens;
};

/** The tokens of each line of `cue.split('\n')`, in order; an empty line has none */
export const tokenizeCue = (cue: string): CueToken[][] => cue.split('\n').map(tokenizeCueLine);
