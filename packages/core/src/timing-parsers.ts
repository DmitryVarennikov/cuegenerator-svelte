import type { TimeEntry } from './types';

// frames can not be more than 74, so floor them instead of round
export const msToFrames = (ms: number): number => Math.floor(parseFloat(0 + '.' + ms) * 75);

export const adobeAudition = (value: string): TimeEntry | undefined => {
  const matches = value.match(/(\d{1,3}):(\d{2}).(\d{3,6})/i);
  if (null === matches) return undefined;

  const mn = Number(matches[1]);
  const sc = Number(matches[2]);
  const ms = Number(matches[3]);
  const fr = msToFrames(ms);
  return { mn, sc, fr };
};

export const soundforge = (value: string): TimeEntry | undefined => {
  const matches = value.match(/(\d{2}:\d{2}:\d{2}[.,:]\d{2})/i);
  if (null === matches) return undefined;

  // frames can be separated by .(dot) or :(colon) or ,(comma)
  const [hr, mn, sc, fr] = matches[0].split(/[:.,]/).map(Number);
  return { mn: mn + hr * 60, sc, fr };
};

// Nero/Winamp formats mm(m):ss(:|.)ii
export const winampNero = (value: string): TimeEntry | undefined => {
  const matches = value.match(/(\d{2,3}:\d{2}[.:]\d{2})/i);
  if (null === matches) return undefined;

  const [mn, sc, fr] = matches[0].split(/[:.]/).map(Number);
  return { mn, sc, fr };
};

export const audacity = (value: string): TimeEntry | undefined => {
  const matches = value.match(/(\d{1,5}).(\d{6})/i);
  if (null === matches) return undefined;

  const milliseconds = Number(matches[2]);
  const seconds = Number(matches[1]);
  const mn = Math.floor(seconds / 60);
  const sc = seconds % 60;
  // frames can not be more than 74, so floor them instead of round
  const fr = msToFrames(milliseconds);
  return { mn, sc, fr };
};

// try to recognise raw cue timings
export const standard = (value: string): TimeEntry | undefined => {
  const matches = value.match(/(\d{1,2}:\d{2}:\d{2})/i);
  if (null === matches) return undefined;

  const time = matches[0].split(':');
  const mn = parseInt(time[0], 10);
  const sc = parseInt(time[1], 10);
  const fr = parseInt(time[2], 10);

  return { mn, sc, fr };
};
