import { describe, expect, it } from 'vitest';
import { readPreferences } from './preferences';

const from = (jar: Record<string, string>) => (name: string) => jar[name];

describe('readPreferences', () => {
  it('defaults: English, Light, normal text (Common p4)', () => {
    expect(readPreferences(from({}))).toEqual({ locale: 'en', theme: 'light', textSize: 'normal' });
  });

  it('reads saved values', () => {
    expect(
      readPreferences(from({ aangan_lang: 'gu', aangan_theme: 'auto', aangan_text: 'xlarge' })),
    ).toEqual({ locale: 'gu', theme: 'auto', textSize: 'xlarge' });
  });

  it('ignores unknown or tampered values', () => {
    expect(
      readPreferences(from({ aangan_lang: 'fr', aangan_theme: '"><script>', aangan_text: 'huge' })),
    ).toEqual({ locale: 'en', theme: 'light', textSize: 'normal' });
  });
});
