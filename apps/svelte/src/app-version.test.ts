import { describe, it, expect } from 'vitest';
import { resolveAppVersion } from './app-version';

describe('resolveAppVersion', () => {
  it('takes the first 7 chars of GITHUB_SHA', () => {
    expect(resolveAppVersion('5c5ca7e2f4db5303409b5699d2763d6ea5d7f286', () => 'aaaaaaa')).toBe('5c5ca7e');
  });
  it('falls back to the local git short sha', () => {
    expect(resolveAppVersion(undefined, () => '8623cee\n')).toBe('8623cee');
    expect(resolveAppVersion('', () => '8623cee')).toBe('8623cee');
  });
  it("falls back to 'dev' when git is unavailable", () => {
    expect(
      resolveAppVersion(undefined, () => {
        throw new Error('not a git repository');
      })
    ).toBe('dev');
    expect(resolveAppVersion(undefined, () => undefined)).toBe('dev');
  });
  it('never returns a value the API would reject', () => {
    expect(resolveAppVersion('$(rm)', () => 'not a sha')).toBe('dev');
  });
});
