import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { visitAt } from '@aangan/validation';
import { MESSAGES } from '../../../i18n/messages';
import { api } from '../../../lib/api';
import { addDays, dayDate, todayDay } from '../../../lib/date';
import { renderWithPrefs } from '../../../test-utils';
import { CallDialog } from './CallDialog';
import { type BrokerDay, callText, type CustomerFull, isDue, wantsOf } from './customer-types';
import { DayCard } from './DayCard';

vi.mock('../../../lib/api', () => ({ api: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
const mocked = vi.mocked(api);
const t = MESSAGES.en.book;
const on = (days: number, hour = 11) => visitAt(addDays(todayDay(), days), hour);
const one: CustomerFull = { id: 'c1', name: 'Zaver Malaviya', phone: '9876501234', purpose: 'SELL', typeId: 'f', type: { en: 'Flat', hi: 'फ्लैट', gu: null }, areaText: 'Zanzarda Road', bhk: 3, max: 4_500_000, status: 'NEW', callAt: null, at: on(-3), callAbout: null, enquiryId: null, notes: [], visits: [] };
let day: BrokerDay;
let sent: unknown[];

beforeEach(() => {
  day = { calls: [], callsTotal: 0, notes: [], visits: [] };
  sent = [];
  mocked.mockImplementation(async (_path, init) => {
    if (init?.method === 'POST') sent.push(init.body);
    return { ok: true, data: day as never };
  });
});
afterEach(cleanup);

describe('customers of a broker (P4, Phase 5.3)', () => {
  it('says how late a call is, by the days in India', () => {
    expect(callText(on(-1), t)).toEqual({ text: '1 day late', tone: 'bad' });
    expect(callText(on(-4), t).text).toBe('4 days late');
    expect(callText(on(0, 19), t)).toEqual({ text: 'Today, 7:00\u00a0PM', tone: 'warn' });
    expect(callText(on(2), t)).toEqual({ text: `${dayDate(addDays(todayDay(), 2))}, 11:00\u00a0AM`, tone: 'off' });
    expect([on(-1), on(0, 19), on(1, 8)].map(isDue)).toEqual([true, true, false]);
  });

  it('says what he looks for with what is known', () => {
    expect(wantsOf(one, MESSAGES.en, 'en')).toBe('Wants to buy: 3 BHK Flat, Zanzarda Road');
    expect(wantsOf({ ...one, purpose: 'RENT', type: null, bhk: null, areaText: null }, MESSAGES.en, 'en')).toBe('Wants on rent');
  });

  it('nothing to do today = no card; else the late ones with one tap to call', async () => {
    const { container, unmount } = renderWithPrefs(<DayCard />, { locale: 'en' });
    await act(async () => {});
    expect(container.querySelector('section')).toBeNull();
    unmount();
    day = { calls: ['A', 'B', 'C', 'D'].map((name, i) => ({ id: name, name, phone: i ? null : '9876501234', at: on(-1), about: null })), callsTotal: 4, notes: [], visits: [{ of: 'enquiry', id: 'e1', name: 'Kiran', at: on(1), property: null, place: null }] };
    renderWithPrefs(<DayCard />, { locale: 'en' });
    await act(async () => {});
    expect(screen.getByRole('link', { name: 'Call: A' }).getAttribute('href')).toBe('tel:+919876501234');
    expect(screen.queryByText('D')).toBeNull();
    expect(screen.getByRole('link', { name: 'All calls for today (4)' }).getAttribute('href')).toBe('/app/customers?due=1');
    expect(screen.getByRole('link', { name: /Kiran/ }).getAttribute('href')).toBe('/app/enquiries/e1');
  });

  it('called: the day brings 11:00 AM with it; without a reminder nothing else is needed', async () => {
    renderWithPrefs(<CallDialog customer={one} called onClose={vi.fn()} onDone={vi.fn()} />, { locale: 'en' });
    const save = screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: new RegExp(dayDate(addDays(todayDay(), 3))) }));
    fireEvent.change(screen.getByLabelText('About what?'), { target: { value: ' Loan ' } });
    fireEvent.click(save);
    await act(async () => {});
    cleanup();
    renderWithPrefs(<CallDialog customer={one} called onClose={vi.fn()} onDone={vi.fn()} />, { locale: 'en' });
    fireEvent.click(screen.getByRole('button', { name: 'No' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await act(async () => {});
    expect(sent).toEqual([
      { at: on(3), about: 'Loan', note: null, called: true },
      { at: null, about: null, note: null, called: true },
    ]);
  });
});
