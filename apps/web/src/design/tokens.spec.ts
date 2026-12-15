import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(path.join(__dirname, 'tokens.css'), 'utf8');

function block(selector: string): Record<string, string> {
  const at = css.indexOf(selector);
  const body = css.slice(css.indexOf('{', at) + 1, css.indexOf('}', at));
  return Object.fromEntries(
    [...body.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1] as string, (m[2] as string).trim()]),
  );
}

describe('design tokens', () => {
  it('Auto (phone in dark mode) uses exactly the Dark values', () => {
    expect(block("  [data-theme='auto'] {")).toEqual(block("[data-theme='dark'] {"));
  });

  it('keeps the locked brand colours (Panel-UI-LOCKED.dc.html)', () => {
    const light = block(':root,');
    expect(light).toMatchObject({ '--brand': '#00bcd4', '--primary': '#00838f', '--onBrand': '#002b36', '--ink': '#111a1e' });
    expect(block("[data-theme='dark'] {")).toMatchObject({ '--bg': '#0e1114', '--card': '#161b1f', '--primary': '#4dd0e1' });
  });

  it('every colour the dark theme changes also exists in light', () => {
    const light = block(':root,');
    for (const key of Object.keys(block("[data-theme='dark'] {"))) expect(light).toHaveProperty(key);
  });
});
