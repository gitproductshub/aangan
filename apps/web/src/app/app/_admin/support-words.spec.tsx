import { SUPPORT } from '@aangan/validation';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { en } from '../../../i18n/en';
import { api } from '../../../lib/api';
import { renderWithPrefs } from '../../../test-utils';
import { BannedWords } from './BannedWords';
import { SupportRules } from './SupportRules';

vi.mock('../../../lib/api', () => ({ api: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => '/app/settings/words' }));
const mocked = vi.mocked(api);
const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>('button', { name });
/** What was sent to the server, without the asking. */
const sent = () => mocked.mock.calls.filter(([, options]) => (options as { method?: string } | undefined)?.method === 'POST').map(([path, options]) => [path, (options as { body: unknown }).body]);
const why = (name: string) => {
  const dialog = screen.getByRole('dialog');
  fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'Because of a test' } });
  fireEvent.click(within(dialog).getByRole('button', { name }));
};

beforeEach(() => {
  mocked.mockReset();
});
afterEach(cleanup);

describe('Aangan control: words and support (Phase 10.10)', () => {
  it('a word: added once, taken away, saved as one list; a tap says where it stands', async () => {
    mocked.mockImplementation((path: string) =>
      Promise.resolve(path.includes('/places') ? { ok: true, data: { items: [{ kind: 'LISTING', id: 'l1', memberId: 'm1', name: 'Shop on MG Road', text: 'a cheat price' }] } } : { ok: true, data: { words: ['cheat', 'fool'], defaults: ['cheat', 'fool'] } }) as never,
    );
    const t = en.bannedWords;
    renderWithPrefs(<BannedWords />);
    const field = await screen.findByLabelText(t.word);
    expect(button(t.save).disabled).toBe(true);
    fireEvent.change(field, { target: { value: ' CHEAT ' } });
    expect(screen.getByText(t.twice)).toBeTruthy();
    expect(button(t.add).disabled).toBe(true);
    fireEvent.change(field, { target: { value: 'Black  Money' } });
    fireEvent.click(button(t.add));
    fireEvent.click(button('Take away fool'));
    fireEvent.click(button(t.save));
    expect(screen.getByRole('dialog').textContent).toContain('black money: Not in it → In the list. fool: In the list → Not in it');
    why(t.save);
    expect(sent()).toEqual([['/admin/words', { words: ['black money', 'cheat'], reason: 'Because of a test' }]]);
    fireEvent.click(await screen.findByRole('button', { name: 'cheat' }));
    expect((await screen.findByText('Shop on MG Road')).closest('a')?.getAttribute('href')).toBe('/app/listings/l1');
  });

  it('support: each card sends only its own; urgent is never slower than normal; two kinds are always on', async () => {
    const rules = { time: { opens: 10, closes: 19, days: [...SUPPORT.days] }, answer: { urgent: 2, normal: 9, closeDays: 7 }, kinds: { urgent: [], off: [] }, numbers: { phone: '+919000000000', whatsapp: null }, staff: { days: 7, late: 0 } };
    mocked.mockResolvedValue({ ok: true, data: { ...rules, defaults: rules } } as never);
    const t = en.supportRules;
    renderWithPrefs(<SupportRules />);
    const card = async (name: string) => within(await screen.findByRole('region', { name }));
    const answer = await card(t.answer);
    fireEvent.change(answer.getByLabelText(t.urgent), { target: { value: '12' } });
    expect(answer.getByRole('alert').textContent).toBe(t.urgentFirst);
    expect(answer.getByRole<HTMLButtonElement>('button', { name: t.save }).disabled).toBe(true);
    fireEvent.change(answer.getByLabelText(t.urgent), { target: { value: '1' } });
    fireEvent.click(answer.getByRole('button', { name: t.save }));
    expect(screen.getByRole('dialog').textContent).toContain('Urgent ticket: 2 support hours → 1 support hour');
    why(t.save);
    expect(sent()).toEqual([['/admin/support-rules', { answer: { urgent: 1, normal: 9, closeDays: 7 }, reason: 'Because of a test' }]]);

    const kinds = await card(t.kinds);
    expect(kinds.getAllByRole('switch')).toHaveLength(5);
    expect(kinds.getAllByText(t.always)).toHaveLength(2);
    const numbers = await card(t.numbers);
    fireEvent.change(numbers.getByLabelText(t.phone), { target: { value: '12345' } });
    expect(numbers.getByRole<HTMLButtonElement>('button', { name: t.save }).disabled).toBe(true);
  });
});
