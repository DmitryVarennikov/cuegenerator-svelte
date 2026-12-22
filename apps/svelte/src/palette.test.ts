import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

// The app's colours are CSS custom properties defined once, in src/app.css; components only use them.
const srcDir = import.meta.dirname;
const tokensFile = 'app.css';

/** Every stylesheet of the app: the .css files and each .svelte component's <style> block, comments removed. */
const styles = readdirSync(srcDir, { recursive: true, encoding: 'utf8' })
  .filter(file => /\.(css|svelte)$/.test(file))
  .map(file => {
    const text = readFileSync(join(srcDir, file), 'utf8');
    const css = file.endsWith('.svelte')
      ? [...text.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1]).join('\n')
      : text;
    return { file: relative(srcDir, join(srcDir, file)), css: css.replace(/\/\*[\s\S]*?\*\//g, '') };
  });

const pureBlackOrWhite = [
  /#(?:000(?:000)?|fff(?:fff)?)\b/i,
  /\b(?:black|white)\b(?!-)/i,
  /rgba?\(\s*0[\s,]+0[\s,]+0\b/,
  /rgba?\(\s*255[\s,]+255[\s,]+255\b/
];
const colourLiteral = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb)\(/i;

describe('the palette', () => {
  it('finds the stylesheets it checks', () => {
    const files = styles.map(s => s.file);
    expect(files).toContain(tokensFile);
    expect(files).toContain(join('routes', 'form.svelte'));
    expect(files).toContain(join('routes', 'help', '+page.svelte'));
  });

  it('has no pure black or white in any stylesheet of the app', () => {
    for (const { file, css } of styles) {
      for (const pattern of pureBlackOrWhite) expect(css, file).not.toMatch(pattern);
    }
  });

  it('writes colour values only in src/app.css: everything else uses its custom properties', () => {
    for (const { file, css } of styles) {
      if (file !== tokensFile) expect(css, file).not.toMatch(colourLiteral);
    }
  });

  it('defines each colour token once, in src/app.css', () => {
    const tokens = styles.find(s => s.file === tokensFile)!.css;
    const defined = [...tokens.matchAll(/(--color-[\w-]+)\s*:/g)].map(m => m[1]);
    expect(defined.length).toBeGreaterThan(0);
    expect(new Set(defined).size).toBe(defined.length);
    for (const { file, css } of styles) {
      if (file !== tokensFile) expect(css, file).not.toMatch(/--color-[\w-]+\s*:/);
    }
  });

  it('catches the literals it bans', () => {
    for (const sample of ['border: 1px solid #000;', 'color: #FFFFFF;', 'color: white;', 'rgb(0, 0, 0)']) {
      expect(
        pureBlackOrWhite.some(p => p.test(sample)),
        sample
      ).toBe(true);
    }
    expect('white-space: pre;').not.toMatch(pureBlackOrWhite[1]);
    expect('background: #fff9e6;').not.toMatch(pureBlackOrWhite[0]);
    expect('background: #fcdf79;').toMatch(colourLiteral);
    expect('#cue { white-space: pre }').not.toMatch(colourLiteral);
  });
});
