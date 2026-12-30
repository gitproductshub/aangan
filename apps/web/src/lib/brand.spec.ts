import { readFileSync } from 'node:fs';
import path from 'node:path';
import { BRAND_COLOR, OWN_TOKENS } from '@aangan/validation';
import { describe, expect, it } from 'vitest';
import { OWN_LOOK } from './brand';
import { brandCss, offlineLook, OWN_SITE_BRAND, shownBrand } from './brand-look';

const NAME = { en: 'Griha', hi: 'गृह', gu: 'ગૃહ' };
const css = readFileSync(path.join(__dirname, '../design/tokens.css'), 'utf8');
const block = (start: string) => css.slice(css.indexOf(start), css.indexOf('\n}', css.indexOf(start)));

describe('branding (Phase 10.12)', () => {
  it('is worked out from the colours that really stand in tokens.css', () => {
    const [light, dark] = [block(":root,\n[data-theme='light'] {"), block("\n[data-theme='dark'] {")];
    for (const [name, value] of Object.entries({ ...OWN_TOKENS.fill, ...OWN_TOKENS.light })) {
      // --focus is one of the shapes, not of the look.
      expect((light + css).toLowerCase(), name).toContain(`--${name.toLowerCase()}: ${value}`);
    }
    for (const [name, value] of Object.entries(OWN_TOKENS.dark)) expect(dark.toLowerCase(), name).toContain(`--${name.toLowerCase()}: ${value}`);
  });

  it('without one the page is as it was: no colours, our name, no links', () => {
    expect(brandCss(null)).toBeNull();
    expect(brandCss(BRAND_COLOR)).toBeNull();
    expect(offlineLook(OWN_SITE_BRAND)).toBeNull();
    expect(shownBrand(OWN_SITE_BRAND, 'hi')).toEqual(OWN_LOOK);
  });

  it('with one: Light, Dark and Auto have its colours, the pictures their addresses', () => {
    const sheet = brandCss('#6d3fc0') ?? '';
    expect(sheet).toMatch(/^:root,\[data-theme='light'\]\{--brand:#6d3fc0;.*\}\[data-theme='dark'\]\{.*\}@media \(prefers-color-scheme:dark\)\{\[data-theme='auto'\]\{.*\}\}$/);
    // It stands in a <style>: nothing in it can end that.
    expect(sheet).not.toMatch(/[<>"\\]/);
    const social = { ...OWN_SITE_BRAND.social, x: 'https://x.com/griha' };
    expect(shownBrand({ ...OWN_SITE_BRAND, version: 'v1', name: NAME, logo: true, social }, 'gu')).toEqual({ ...OWN_LOOK, name: 'ગૃહ', latin: 'Griha', logo: '/api/v1/site/brand/logo?v=v1', social: [['x', 'https://x.com/griha']] });
    expect(JSON.parse(offlineLook({ ...OWN_SITE_BRAND, name: NAME, color: '#6d3fc0' }) ?? '')).toMatchObject({ name: 'Griha', light: { brand: '#6d3fc0' } });
  });
});
