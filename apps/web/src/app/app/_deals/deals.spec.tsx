import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../../../i18n/messages';
import { api } from '../../../lib/api';
import { renderWithPrefs } from '../../../test-utils';
import { Calculator } from './Calculator';
import { amountText, daysText, type DealFull } from './deal-types';
import { CameDialog, DoneDialog } from './DealDialogs';

vi.mock('../../../lib/api', () => ({ api: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
const t = MESSAGES.en.deal;
const one: DealFull = { id: 'd1', kind: 'BUY', name: 'Kanu Bhai', property: null, place: 'Flat', amount: 4_500_000, feeTotal: 45_000, received: 20_000, stage: 'PAPERS', stageAt: new Date().toISOString(), customerId: null, feeKind: 'PERCENT', fee: 1, note: null, at: new Date().toISOString(), payments: [] };
let sent: unknown[];

beforeEach(() => {
  sent = [];
  vi.mocked(api).mockImplementation(async (_path, init) => {
    sent.push(init?.body);
    return { ok: true, data: {} as never };
  });
});
afterEach(cleanup);
const type = (name: string, value: string) => fireEvent.change(screen.getByRole('textbox', { name }), { target: { value } });

describe('deals and commission (P4, V4-7, Phase 5.4)', () => {
  it('says a price, and how long a deal stands', () => {
    expect([amountText('SELL', 4_500_000, MESSAGES.en), amountText('RENT', 14_000, MESSAGES.en)]).toEqual(['₹45 lakh', '₹14,000 a month']);
    expect([0, 1, 9].map((n) => daysText(new Date(Date.now() - n * 86_400_000 - 1000).toISOString(), t))).toEqual(['today', '1 day', '9 days']);
  });

  it('done: price and commission stand there already; the rupees follow the price', async () => {
    renderWithPrefs(<DoneDialog deal={one} onClose={vi.fn()} onDone={vi.fn()} />, { locale: 'en' });
    expect(screen.getByText('That is ₹45,000.')).toBeTruthy();
    type('Price of the property', '4400000');
    expect(screen.getByText('That is ₹44,000.')).toBeTruthy();
    const go = screen.getByRole('button', { name: 'Deal is done' }) as HTMLButtonElement;
    type('Percent of the price', '25');
    expect(go.disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: '2%' }));
    fireEvent.click(go);
    await act(async () => {});
    expect(sent).toEqual([{ stage: 'DONE', amount: 4_400_000, feeKind: 'PERCENT', fee: 2 }]);
  });

  it('commission came: what is left stands there, today is chosen', async () => {
    renderWithPrefs(<CameDialog deal={one} onClose={vi.fn()} onDone={vi.fn()} />, { locale: 'en' });
    expect((screen.getByLabelText('How much came?') as HTMLInputElement).value).toBe('25000');
    fireEvent.click(screen.getByRole('button', { name: 'Yesterday' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await act(async () => {});
    const day = new Date(Date.now() + 5.5 * 3_600_000 - 86_400_000).toISOString().slice(0, 10);
    expect(sent).toEqual([{ amount: 25_000, day }]);
  });

  it('the calculator: both sides, another broker, and one month of rent', () => {
    renderWithPrefs(<Calculator />, { locale: 'en' });
    const mine = () => screen.getByRole('region', { name: 'For me' }).querySelector('b')?.textContent;
    expect(mine()).toBe('₹0');
    type('Price of the property', '5000000');
    expect(mine()).toBe('₹1,00,000');
    fireEvent.click(screen.getByRole('button', { name: '60% for me' }));
    expect(mine()).toBe('₹60,000');
    expect(screen.getByText('For the other broker').nextSibling?.textContent).toBe('₹40,000');
    fireEvent.click(screen.getByRole('button', { name: 'Rent' }));
    type('Rent a month', '14000');
    fireEvent.click(screen.getByRole('button', { name: 'No, only me' }));
    expect(mine()).toBe('₹14,000');
  });
});
