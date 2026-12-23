import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PolicySection, PolicyTexts } from '@aangan/validation';
import { renderWithPrefs, replace } from '../../../test-utils';
import { type Member, MemberProvider } from '../member-context';
import { PolicyPreviewScreen } from './PolicyPreviewScreen';
import { PolicyScreen } from './PolicyScreen';
import { PolicyVersionScreen } from './PolicyVersionScreen';

const admin: Member = { id: 'a', fullName: 'Admin', email: 'a@example.com', role: 'SUPER_ADMIN', status: 'ACTIVE', sessionKind: 'admin', demo: null, rowsPerPage: 20 };
const section = (name: string, points = [`${name} one`, `${name} two`]): PolicySection => ({ en: { heading: name, points }, hi: { heading: `${name} hi`, points }, gu: { heading: `${name} gu`, points } });
const texts: PolicyTexts = { terms: [section('Who we are', ['Company [ADDRESS]']), section('Money')], privacy: [section('Your data')] };
const live = { number: 2, publishedOn: '2026-12-12', texts };
const versions = { items: [{ id: 'v-2', number: 2, publishedOn: '2026-12-12', publishedAt: '2026-12-12T06:30:00Z', publishedBy: null }], total: 1, page: 1, pageSize: 20 };

type Call = { url: string; body?: Record<string, unknown> };
/** `answer` undefined = the live texts and the list of versions. */
function serve(answer: (call: Call) => Response | object | undefined, draft: object | null = null): Call[] {
  const calls: Call[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    const call = { url: String(url).replace('/api/v1', ''), body: init?.body ? JSON.parse(String(init.body)) : undefined };
    calls.push(call);
    const got = answer(call) ?? (call.url.startsWith('/admin/policy/versions') ? versions : { live, draft });
    return got instanceof Response ? got : new Response(JSON.stringify(got));
  });
  return calls;
}
const show = (ui: React.ReactElement) => renderWithPrefs(<MemberProvider value={admin}>{ui}</MemberProvider>);
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>('button', { name });
const pick = (name: RegExp) => fireEvent.click(screen.getByRole('radio', { name }));
const changedDraft = (rev = 4) => ({ rev, savedAt: '2026-12-23T06:00:00Z', texts: { ...texts, terms: [texts.terms[0], section('Payments')] } });

describe('Super Admin: Terms / Privacy (Phase 2.2a)', () => {
  beforeEach(() => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
    replace.mockClear();
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('nothing changed: live version, sections, no Publish; [ ] to fill and the versions are shown', async () => {
    serve(() => undefined);
    show(<PolicyScreen />);
    expect(await screen.findByText('Version 2 is live')).toBeTruthy();
    expect(screen.getByText('Since 12/12/2026')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Preview and publish' })).toBeNull();
    expect(button(/Who we are/).textContent).toContain('Fill the [ ]');
    expect(button(/Money/).textContent).toContain('2 points');
    expect((await screen.findByRole('link', { name: /Version 2 · 12\/12\/2026/ })).getAttribute('href')).toBe('/app/settings/policy/v-2');
    fireEvent.click(button('Privacy Policy'));
    expect(button(/Your data/)).toBeTruthy();
    fireEvent.click(button('Terms & Conditions'));
  });

  it('a section: Save is off until something really changed; saved into the draft with its number', async () => {
    const calls = serve((c) => (c.url === '/admin/policy/draft' ? changedDraft(1) : undefined));
    show(<PolicyScreen />);
    fireEvent.click(await screen.findByRole('button', { name: /Money/ }));
    // "Automatic" is chosen for a section that is complete: only English is written (owner, 23/12/2026).
    expect(screen.getByRole('radio', { name: /Automatic/ }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getAllByRole('textbox')).toHaveLength(2);
    expect(button('Save').disabled).toBe(true);
    type('Heading (English)', '  Money ');
    expect(button('Save').disabled).toBe(true);
    type('Heading (English)', 'Payments');
    type('Points (English)', 'First\n\n  Second  \n');
    fireEvent.click(button('Save'));
    expect(await screen.findByText('Saved in the draft')).toBeTruthy();
    expect(calls.find((c) => c.url === '/admin/policy/draft')?.body).toEqual({
      rev: 0,
      doc: 'terms',
      change: 'save',
      index: 1,
      english: { heading: 'Payments', points: ['First', 'Second'] },
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('link', { name: 'Preview and publish' })).toBeTruthy();
    expect(button(/Payments/).textContent).toContain('Changed');
  });

  it('closing with something typed asks first; leaving with Back keeps it in the draft', async () => {
    const calls = serve((c) => (c.url === '/admin/policy/draft' ? changedDraft(1) : undefined));
    const { unmount } = show(<PolicyScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Add section' }));
    expect(screen.getByRole('dialog', { name: 'New section' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
    // First the way to write it, then the fields.
    expect(screen.queryAllByRole('textbox')).toHaveLength(0);
    expect(button('Save').disabled).toBe(true);
    pick(/Automatic/);
    type('Heading (English)', 'Refunds');
    fireEvent.click(button('Cancel'));
    fireEvent.click(button('No, keep writing'));
    expect(screen.getByLabelText<HTMLInputElement>('Heading (English)').value).toBe('Refunds');
    fireEvent.click(button('Cancel'));
    fireEvent.click(button('Yes, close'));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(calls.some((c) => c.url === '/admin/policy/draft')).toBe(false);

    fireEvent.click(button('Add section'));
    pick(/Automatic/);
    type('Heading (English)', 'Refunds');
    unmount();
    await waitFor(() => expect(calls.find((c) => c.url === '/admin/policy/draft')?.body).toMatchObject({ change: 'add', doc: 'terms', english: { heading: 'Refunds', points: [] } }));
  });

  it('all three languages by hand: says what is still empty, sends the three texts, never the English alone', async () => {
    const calls = serve((c) => (c.url === '/admin/policy/draft' ? changedDraft(1) : undefined));
    show(<PolicyScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Add section' }));
    pick(/Automatic/);
    type('Heading (English)', 'Refunds');
    type('Points (English)', 'One\nTwo');
    // Changed his mind: what he wrote stays.
    pick(/I write all three myself/);
    expect(screen.getAllByRole('textbox')).toHaveLength(6);
    expect(screen.getByLabelText<HTMLInputElement>('Heading (English)').value).toBe('Refunds');
    expect(screen.getByText('Still to write: हिंदी, ગુજરાતી')).toBeTruthy();
    type('Heading (हिंदी)', 'रिफंड');
    type('Points (हिंदी)', 'एक');
    type('Heading (ગુજરાતી)', 'રિફંડ');
    type('Points (ગુજરાતી)', 'એક\nબે');
    expect(screen.queryByText(/Still to write/)).toBeNull();
    expect(screen.getByText('The languages do not have the same number of points.')).toBeTruthy();
    type('Points (हिंदी)', 'एक\nदो');
    expect(screen.queryByText(/same number of points/)).toBeNull();
    fireEvent.click(button('Save'));
    expect(await screen.findByText('Saved in the draft')).toBeTruthy();
    expect(calls.find((c) => c.url === '/admin/policy/draft')?.body).toEqual({
      rev: 0,
      doc: 'terms',
      change: 'add',
      index: 2,
      section: { en: { heading: 'Refunds', points: ['One', 'Two'] }, hi: { heading: 'रिफंड', points: ['एक', 'दो'] }, gu: { heading: 'રિફંડ', points: ['એક', 'બે'] } },
    });
  });

  it('a section he began to write himself: marked, opens in the three languages; not translated: Save alone tries again', async () => {
    const none = { heading: '', points: [] };
    const begun = { ...section('Refunds'), hi: { heading: 'रिफंड', points: [] } };
    const waiting = { ...section('Later'), hi: none, gu: none };
    const calls = serve((c) => (c.url === '/admin/policy/draft' ? changedDraft(6) : undefined), { rev: 5, texts: { ...texts, privacy: [begun, waiting] } });
    show(<PolicyScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Privacy Policy' }));
    expect(button(/Later/).textContent).toContain('Not translated yet');
    expect(button(/Refunds/).textContent).toContain('A language is not complete');
    fireEvent.click(button(/Refunds/));
    expect(screen.getAllByRole('textbox')).toHaveLength(6);
    expect(button('Save').disabled).toBe(true);
    fireEvent.click(button('Cancel'));
    fireEvent.click(button(/Later/));
    fireEvent.click(button('Save'));
    await waitFor(() => expect(calls.find((c) => c.url === '/admin/policy/draft')?.body).toMatchObject({ change: 'save', index: 1, english: waiting.en }));
    cleanup();
    show(<PolicyPreviewScreen />);
    expect(await screen.findByText('Privacy Policy · Section 1: A language is not complete')).toBeTruthy();
    expect(button('Publish version 3').disabled).toBe(true);
    // The choice of the text is remembered: back for the next test.
    fireEvent.click(button('Terms & Conditions'));
  });

  it('move and delete a section; changed in another window: said in simple words, nothing lost', async () => {
    let clash = true;
    const calls = serve((c) => {
      if (c.url !== '/admin/policy/draft') return undefined;
      return clash ? new Response(JSON.stringify({ code: 'POLICY_DRAFT_CHANGED' }), { status: 409 }) : { ...changedDraft(6), texts: { ...texts, terms: [texts.terms[0]] } };
    });
    show(<PolicyScreen />);
    fireEvent.click(await screen.findByRole('button', { name: /Money/ }));
    expect(button('Move down').disabled).toBe(true);
    fireEvent.click(button('Move up'));
    expect((await screen.findByRole('alert')).textContent).toBe('Changed meanwhile. Open it again.');
    clash = false;
    fireEvent.click(button('Delete'));
    const ask = screen.getByRole('dialog', { name: 'Delete “Money”?' });
    fireEvent.click(within(ask).getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('Section deleted')).toBeTruthy();
    expect(calls.filter((c) => c.url === '/admin/policy/draft').map((c) => c.body?.change)).toEqual(['up', 'remove']);
    expect(screen.queryByRole('button', { name: /Money/ })).toBeNull();
  });

  it('Discard changes: asked first, then the live text is back', async () => {
    const calls = serve((c) => (c.url.endsWith('/discard') ? new Response(null, { status: 204 }) : undefined), changedDraft());
    show(<PolicyScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Discard changes' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Discard changes' }));
    expect(await screen.findByText('Changes discarded')).toBeTruthy();
    expect(calls.some((c) => c.url === '/admin/policy/draft/discard')).toBe(true);
    expect(button(/Money/)).toBeTruthy();
  });

  it('preview: changed sections marked, publish asks who must agree again (all, unless chosen otherwise)', async () => {
    const calls = serve((c) => (c.url.endsWith('/publish') ? { number: 3, publishedOn: '2026-12-23' } : undefined), changedDraft());
    show(<PolicyPreviewScreen />);
    const changed = await screen.findByRole('heading', { name: /2\. Payments/ });
    expect(changed.textContent).toContain('Changed');
    expect(screen.getByRole('heading', { name: '1. Who we are' })).toBeTruthy();
    expect(screen.getByText('You can publish, but the text still has [ ] to fill.')).toBeTruthy();
    fireEvent.click(button('हिंदी'));
    expect(screen.getByRole('heading', { name: /2\. Payments hi/ })).toBeTruthy();
    fireEvent.click(button('Publish version 3'));
    const ask = screen.getByRole('dialog', { name: 'Publish version 3?' });
    const choice = (name: RegExp) => within(ask).getByRole('radio', { name });
    expect(choice(/All members agree again/).getAttribute('aria-checked')).toBe('true');
    fireEvent.click(choice(/Small fix, do not ask again/));
    expect(choice(/All members agree again/).getAttribute('aria-checked')).toBe('false');
    // Closed and opened again: the safe answer is back.
    fireEvent.click(within(ask).getByRole('button', { name: 'Cancel' }));
    fireEvent.click(button('Publish version 3'));
    expect(screen.getByRole('radio', { name: /All members agree again/ }).getAttribute('aria-checked')).toBe('true');
    fireEvent.click(screen.getByRole('radio', { name: /Small fix/ }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Publish' }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/app/settings/policy'));
    expect(calls.find((c) => c.url.endsWith('/publish'))?.body).toEqual({ rev: 4, askAgain: false });
  });

  it('not translated: English is saved, Publish off, "Translate again" says why it failed and then goes on', async () => {
    const none = { heading: '', points: [] };
    const waiting = { rev: 5, texts: { ...texts, terms: [...texts.terms, { en: { heading: 'Refunds', points: ['One'] }, hi: none, gu: none }] } };
    const ready = { rev: 6, texts: { ...texts, terms: [...texts.terms, section('Refunds')] } };
    let up = false;
    serve((c) => {
      if (c.url === '/admin/policy/draft') return waiting;
      if (!c.url.endsWith('/translate')) return undefined;
      return up ? ready : new Response(JSON.stringify({ code: 'TRANSLATE_FAILED' }), { status: 409 });
    });
    show(<PolicyScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Add section' }));
    pick(/Automatic/);
    type('Heading (English)', 'Refunds');
    type('Points (English)', 'One');
    fireEvent.click(button('Save'));
    expect(await screen.findByText('Saved, but not in all languages yet')).toBeTruthy();
    expect(button(/Refunds/).textContent).toContain('Not translated yet');
    cleanup();

    serve((c) => (c.url.endsWith('/translate') ? (up ? ready : new Response(JSON.stringify({ code: 'TRANSLATE_FAILED' }), { status: 409 })) : undefined), waiting);
    show(<PolicyPreviewScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Translate again' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Translation failed. Try again later.');
    expect(button('Publish version 3').disabled).toBe(true);
    up = true;
    fireEvent.click(button('Translate again'));
    await waitFor(() => expect(button('Publish version 3').disabled).toBe(false));
    expect(screen.queryByRole('button', { name: 'Translate again' })).toBeNull();
  });

  it('preview: a section without its English = Publish off, and it says where', async () => {
    const half = { ...section('Refunds'), en: { heading: 'Refunds', points: [] } };
    serve(() => undefined, { rev: 5, texts: { ...texts, privacy: [...texts.privacy, half] } });
    show(<PolicyPreviewScreen />);
    expect(await screen.findByText('Privacy Policy · Section 2: English is empty')).toBeTruthy();
    expect(button('Publish version 3').disabled).toBe(true);
  });

  it('preview without a change: nothing to publish', async () => {
    serve(() => undefined, { rev: 5, texts });
    show(<PolicyPreviewScreen />);
    expect(await screen.findByText('Nothing to publish')).toBeTruthy();
  });

  it('an old version opens only to read; one that does not exist says so', async () => {
    serve((c) => (c.url.endsWith('/v-2') ? live : new Response(JSON.stringify({ code: 'POLICY_NOT_FOUND' }), { status: 404 })));
    show(<PolicyVersionScreen id="v-2" />);
    expect(await screen.findByText('Version 2 · 12/12/2026')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Publish|Save/ })).toBeNull();
    cleanup();
    show(<PolicyVersionScreen id="nope" />);
    expect(await screen.findByText('This version was not found.')).toBeTruthy();
  });
});
