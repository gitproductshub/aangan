import { describe, expect, it } from 'vitest';
import { LOCALES } from '../i18n/config';
import { MESSAGES } from '../i18n/messages';
import { isTextKey } from '@aangan/validation';
import { allTexts, withChanges } from './changed-texts';

const OURS = { site: { title: 'Find your home', count: '{n} homes here', how: [['Search', 'Pick a city.'], ['Talk', 'Call.']], pre: 'I agree to the ' }, done: { 'words.change': 'Words changed' } };

describe('Words that Super Admin wrote in another way (Phase 10.11)', () => {
  it('stand at their place; the rest and the original stay', () => {
    const now = withChanges(OURS, { 'site.title': 'Your new home', 'site.how.1.0': 'Call', 'done.words.change': 'List changed', 'site.pre': 'Yes to the' });
    expect(now).toEqual({ site: { title: 'Your new home', count: '{n} homes here', how: [['Search', 'Pick a city.'], ['Call', 'Call.']], pre: 'Yes to the ' }, done: { 'words.change': 'List changed' } });
    expect(OURS.site.title).toBe('Find your home');
    expect(Array.isArray(now.site.how[1])).toBe(true);
    expect(withChanges(OURS, {})).toBe(OURS);
  });

  it('what does not fit counts for nothing', () => {
    const wrongs: Record<string, string>[] = [{ 'site.count': 'Homes here' }, { 'site.count': '{n} of {m} homes' }, { 'site.title': ' ' }, { 'site.title': 'x'.repeat(200) }, { 'site.nothing': 'x' }, { site: 'x' }, { 'site.how': 'x' }, { 'site.title.x': 'x' }, { '__proto__.x': 'x' }, { 'site.how.length': '9' }];
    for (const wrong of wrongs) expect(withChanges(OURS, wrong), JSON.stringify(wrong)).toBe(OURS);
    expect(({} as { x?: string }).x).toBeUndefined();
  });

  it('every text of the language files has a key the server takes, and can be found again', () => {
    for (const locale of LOCALES) {
      const texts = allTexts(MESSAGES[locale]);
      expect(texts.length).toBeGreaterThan(5000);
      for (const [key] of texts) expect(isTextKey(key), key).toBe(true);
    }
    const some = allTexts(MESSAGES.en).filter((_, i) => i % 97 === 0);
    const next = withChanges(MESSAGES.en, Object.fromEntries(some.map(([key, text]) => [key, `${text.trim()}!`])));
    const now = new Map(allTexts(next));
    for (const [key, text] of some) expect(now.get(key)?.trim(), key).toBe(`${text.trim()}!`);
  });
});
