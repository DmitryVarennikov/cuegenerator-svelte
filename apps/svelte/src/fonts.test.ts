import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// src/fonts.css copies each subset's unicode-range and woff2 file name from @fontsource's own <weight>.css (the
// per-subset CSS files carry no unicode-range). These tests compare the copy with the installed package, so an upgrade
// that moves glyphs between subsets or renames a file fails here instead of rendering a tracklist in a fallback font.
const subsets = ['cyrillic', 'latin', 'latin-ext'];
const require = createRequire(import.meta.url);

type Face = { subset: string; file: string; range: string };

const normalizeRange = (range: string) => range.replace(/\s+/g, '').toUpperCase();
const declaration = (block: string, property: string) =>
  new RegExp(`(?:^|[;{\\s])${property}\\s*:\\s*([^;]+);`).exec(block)?.[1].trim();

/** The faces of src/fonts.css, comments removed, with the package, weight and subset their woff2 file names. */
const appFaces = [
  ...readFileSync(join(import.meta.dirname, 'fonts.css'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .matchAll(/@font-face\s*\{([^}]*)\}/g)
].map(([, block]) => {
  const src = declaration(block, 'src') ?? '';
  const url = /url\('?(@fontsource\/([\w-]+)\/files\/([\w.-]+\.woff2))'?\)/.exec(src);
  const family = url?.[2] ?? '';
  const file = url?.[3] ?? '';
  const weight = declaration(block, 'font-weight') ?? '';
  const subset = new RegExp(`^${family}-(.+)-${weight}-normal\\.woff2$`).exec(file)?.[1] ?? `unknown: ${file}`;
  return {
    pkg: `@fontsource/${family}`,
    specifier: url?.[1] ?? '',
    weight,
    subset,
    file,
    range: normalizeRange(declaration(block, 'unicode-range') ?? '')
  };
});

/** The latin, latin-ext and cyrillic faces of the installed package's <weight>.css, keyed by its own face labels. */
function packageFaces(pkg: string, weight: string): Face[] {
  const css = readFileSync(require.resolve(`${pkg}/${weight}.css`), 'utf8');
  const family = pkg.replace('@fontsource/', '');
  return [...css.matchAll(/\/\*\s*([\w-]+)\s*\*\/\s*@font-face\s*\{([^}]*)\}/g)]
    .map(([, label, block]) => ({
      subset: new RegExp(`^${family}-(.+)-${weight}-normal$`).exec(label)?.[1] ?? label,
      file: /url\(\.\/files\/([\w.-]+\.woff2)\)/.exec(declaration(block, 'src') ?? '')?.[1] ?? '',
      range: normalizeRange(declaration(block, 'unicode-range') ?? '')
    }))
    .filter(face => subsets.includes(face.subset));
}

const bySubset = (a: Face, b: Face) => a.subset.localeCompare(b.subset);
const fontFaces = [...new Set(appFaces.map(face => `${face.pkg} ${face.weight}`))].map(key => key.split(' '));

describe('src/fonts.css', () => {
  it('declares the three subsets of IBM Plex Sans 400 and 600 and IBM Plex Mono 400', () => {
    expect(fontFaces.map(([pkg, weight]) => `${pkg} ${weight}`).sort()).toEqual([
      '@fontsource/ibm-plex-mono 400',
      '@fontsource/ibm-plex-sans 400',
      '@fontsource/ibm-plex-sans 600'
    ]);
    expect(appFaces).toHaveLength(9);
  });

  it.each(fontFaces)(
    'has the unicode-range and woff2 file of each subset of the installed %s %s.css',
    (pkg, weight) => {
      const expected = packageFaces(pkg, weight).sort(bySubset);
      expect(expected.map(face => face.subset)).toEqual(subsets);
      const actual = appFaces
        .filter(face => face.pkg === pkg && face.weight === weight)
        .map(({ subset, file, range }) => ({ subset, file, range }))
        .sort(bySubset);
      expect(actual).toEqual(expected);
    }
  );

  it('names woff2 files the installed packages have', () => {
    for (const face of appFaces) expect(existsSync(require.resolve(face.specifier)), face.specifier).toBe(true);
  });
});
