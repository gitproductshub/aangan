import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { en } from '../../../i18n/en';
import { MESSAGES } from '../../../i18n/messages';
import { api } from '../../../lib/api';
import { allTexts, type Changed, NO_CHANGE } from '../../../lib/changed-texts';
import { renderWithPrefs } from '../../../test-utils';
import { findWords, groupOf, ownText, TEXT_GROUPS, WEBSITE, WHATSAPP_TEXTS } from './own-texts';
import { TextDialog } from './TextDialog';

vi.mock('../../../lib/api', () => ({ api: vi.fn() }));
const mocked = vi.mocked(api);
const t = en.ownTexts;
const ALL = { en: allTexts(MESSAGES.en), hi: allTexts(MESSAGES.hi), gu: allTexts(MESSAGES.gu) };
const all = { q: '', group: null, only: false, page: 1, rows: 20 };
const CHANGED: Changed = { en: { 'site.heroTitle': 'Your next home' }, hi: {}, gu: { 'login.lgPre': 'આગળ વધીને તમે ' } };

beforeEach(() => {
  mocked.mockReset();
  mocked.mockResolvedValue({ ok: true, data: undefined } as never);
});
afterEach(cleanup);

describe('which words stand where', () => {
  it('every text of the pages Website and Messages is there, in the three languages', () => {
    for (const key of [...WEBSITE.flatMap((p) => p.keys), ...Object.values(WHATSAPP_TEXTS).flatMap((list) => list.map(([, key]) => key))]) {
      const text = ownText(MESSAGES, NO_CHANGE, key);
      expect([text.was.en, text.was.hi, text.was.gu].every((x) => x), key).toBe(true);
      expect(text.now).toEqual(text.was);
    }
    expect(ownText(MESSAGES, CHANGED, 'site.heroTitle').now).toEqual({ ...ownText(MESSAGES, NO_CHANGE, 'site.heroTitle').was, en: 'Your next home' });
  });

  it('searching: any language, the same words once with all their places, only one group, only the changed ones', () => {
    const save = findWords(ALL, NO_CHANGE, { ...all, q: ' SAVE ' });
    expect(save.items[0]?.now.en).toBe('Save');
    expect(save.items[0]?.keys.length).toBeGreaterThan(5);
    expect(save.items.every((x) => x.keys.length <= 300)).toBe(true);
    const word = save.items[0]?.now.gu ?? '';
    expect(findWords(ALL, NO_CHANGE, { ...all, q: word }).items.some((x) => x.now.en === 'Save')).toBe(true);
    const only = findWords(ALL, CHANGED, { ...all, only: true });
    expect(only.items.map((x) => x.keys[0]).sort()).toEqual(['login.lgPre', 'site.heroTitle']);
    expect(only.changed).toBe(2);
    const login = findWords(ALL, CHANGED, { ...all, only: true, group: 'login' });
    expect([login.total, login.changed]).toEqual([1, 2]);
    // Every place is found, page after page, once.
    const [one, two] = [findWords(ALL, NO_CHANGE, all), findWords(ALL, NO_CHANGE, { ...all, page: 2 })];
    expect(one.items).toHaveLength(20);
    expect(two.items.some((x) => one.items.some((y) => y.keys[0] === x.keys[0]))).toBe(false);
    for (const group of TEXT_GROUPS) expect(findWords(ALL, NO_CHANGE, { ...all, group }).total, group).toBeGreaterThan(50);
    expect(groupOf('site.heroTitle')).toBe('website');
  });
});

describe('the card with the three languages', () => {
  const field = (l: string) => screen.getByRole<HTMLInputElement>('textbox', { name: `${t.words} (${l})` });
  const button = (name: string) => within(screen.getByRole('dialog')).getByRole<HTMLButtonElement>('button', { name });
  const show = (was: string, now = was, saved = vi.fn()) => {
    const three = (text: string) => ({ en: text, hi: text, gu: text });
    renderWithPrefs(<TextDialog area="APP" title="Home" line={{ id: 'x', texts: [{ keys: ['a.b', 'c'], was: three(was), now: { ...three(was), en: now } }] }} onClose={vi.fn()} onSaved={saved} />, { locale: 'en' });
    return saved;
  };

  it('says what does not fit, and sends only what is another one; our own words = null', async () => {
    const saved = show('{n} homes here');
    expect(screen.getByText('The same words stand in 2 places. They change everywhere.')).toBeTruthy();
    expect(button('Save').disabled).toBe(true);
    for (const [text, says] of [['Homes', 'Leave this in, once: {n}'], ['', t.wrong.EMPTY], [`{n} ${'x'.repeat(60)}`, 'At most 34 letters fit here']] as const) {
      fireEvent.change(field('English'), { target: { value: text } });
      expect(screen.getByText(says)).toBeTruthy();
      expect(button('Save').disabled).toBe(true);
    }
    fireEvent.change(field('English'), { target: { value: ' {n} homes  in Junagadh ' } });
    await act(async () => fireEvent.click(button('Save')));
    expect(mocked).toHaveBeenLastCalledWith('/admin/texts', { method: 'POST', body: { area: 'APP', texts: [{ keys: ['a.b', 'c'], en: '{n} homes in Junagadh', hi: null, gu: null }] } });
    expect(saved).toHaveBeenCalledOnce();
  });

  it("back to Aangan's own words with one button, and the code when the server asks", async () => {
    const saved = show('Homes', 'Houses');
    mocked.mockResolvedValueOnce({ ok: false, error: { code: 'TWO_FACTOR_REQUIRED' } } as never);
    fireEvent.click(button(t.ours));
    expect(field('English').value).toBe('Homes');
    await act(async () => fireEvent.click(button('Save')));
    expect(mocked).toHaveBeenLastCalledWith('/admin/texts', { method: 'POST', body: { area: 'APP', texts: [{ keys: ['a.b', 'c'], en: null, hi: null, gu: null }] } });
    expect(saved).not.toHaveBeenCalled();
    expect(screen.getByText(en.admin.codeSub)).toBeTruthy();
    await act(async () => fireEvent.change(screen.getByRole('textbox'), { target: { value: '123456' } }));
    await act(async () => {});
    expect(mocked).toHaveBeenCalledWith('/admin/2fa/confirm', { method: 'POST', body: { code: '123456' } });
    expect(saved).toHaveBeenCalledOnce();
  });
});
