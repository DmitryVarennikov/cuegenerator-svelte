import { describe, it, expect } from 'vitest';
import { adobeAudition, audacity, msToFrames, soundforge, standard, winampNero } from './timing-parsers';

describe('TimingParsers', () => {
  describe('standard', () => {
    it('DD:DD:DD', () => {
      const actual = standard(' 01:23:45 ');
      expect(actual).toEqual({ fr: 45, mn: 1, sc: 23 });
    });
    it('D:DD:DD', () => {
      const actual = standard(' 0:05:47 ');
      expect(actual).toEqual({ fr: 47, mn: 0, sc: 5 });
    });
    it('no match', () => {
      expect(standard('5:47')).toBeUndefined();
    });
  });

  describe('msToFrames', () => {
    it('floors the fraction of a second into 75 frames', () => {
      expect(msToFrames(500)).toBe(37);
      expect(msToFrames(999999)).toBe(74);
    });
  });

  describe('adobeAudition', () => {
    it('m:ss.mmm', () => {
      expect(adobeAudition('Marker 02 0:09.623')).toEqual({ mn: 0, sc: 9, fr: 46 });
    });
    it('no match', () => {
      expect(adobeAudition('01:02:03')).toBeUndefined();
    });
  });

  describe('soundforge', () => {
    it.each([
      ['01:10:38:52', { mn: 70, sc: 38, fr: 52 }],
      ['02:01:50.04', { mn: 121, sc: 50, fr: 4 }],
      ['02:01:50,04', { mn: 121, sc: 50, fr: 4 }],
    ])('%s', (value, expected) => {
      expect(soundforge(` 22   ${value}`)).toEqual(expected);
    });
    it('no match', () => {
      expect(soundforge('01:02:03')).toBeUndefined();
    });
  });

  describe('winampNero', () => {
    it.each([
      ['120:10.01', { mn: 120, sc: 10, fr: 1 }],
      ['50:10:01', { mn: 50, sc: 10, fr: 1 }],
    ])('%s', (value, expected) => {
      expect(winampNero(`01 ${value} (Split)`)).toEqual(expected);
    });
    it('no match', () => {
      expect(winampNero('5:10')).toBeUndefined();
    });
  });

  describe('audacity', () => {
    it.each([
      ['5541.293333    7143.640000     19', { mn: 92, sc: 21, fr: 21 }],
      ['0.500000    1.000000', { mn: 0, sc: 0, fr: 37 }],
      ['59.000000', { mn: 0, sc: 59, fr: 0 }],
    ])('%s', (value, expected) => {
      expect(audacity(value)).toEqual(expected);
    });
    it('no match', () => {
      expect(audacity('12:34')).toBeUndefined();
    });
  });
});
