import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../../../lib/api';
import { renderWithPrefs } from '../../../test-utils';
import { ClaimsCard } from './ClaimsCard';
import { CustomerBrokers } from './CustomerBrokers';
import type { CustomerFull } from './customer-types';

vi.mock('../../../lib/api', () => ({ api: vi.fn() }));
const mocked = vi.mocked(api);
const at = '2026-12-24T05:30:00.000Z';
const one: CustomerFull = { id: 'c1', name: 'Zaver Malaviya', phone: '9876501234', purpose: 'SELL', typeId: 'f', type: { en: 'Flat', hi: null, gu: null }, areaText: null, bhk: 3, max: null, status: 'NEW', callAt: null, at, callAbout: null, enquiryId: null, notes: [], visits: [] };
let answers: Record<string, unknown>;
let sent: unknown[];
const show = async (ui: React.ReactElement) => {
  renderWithPrefs(ui, { locale: 'en' });
  for (let i = 0; i < 3; i++) await act(async () => {});
};
const register = async (name: string) => {
  fireEvent.click(screen.getByRole('button', { name: 'Register a customer' }));
  const card = within(await screen.findByRole('dialog', { name: 'Which customer?' }));
  await card.findAllByRole('radio');
  fireEvent.click(card.getByRole('radio', { name: (label) => label.includes(name) }));
  fireEvent.click(card.getByRole('button', { name: 'Register' }));
  for (let i = 0; i < 4; i++) await act(async () => {});
};

beforeEach(() => {
  sent = [];
  answers = { '/broker/claims': { may: true, total: 2, items: [{ id: 'r1', by: 'Hiren Joshi', at, mine: false, customer: null }, { id: 'r2', by: 'Me', at, mine: true, customer: { id: 'c9', name: 'Ramesh Patel' } }] }, '/broker/customers': { items: [one, { ...one, id: 'c2', name: 'No Number', phone: null }] } };
  mocked.mockImplementation(async (path, init) => {
    if (init?.method === 'POST') sent.push(init.body);
    return { ok: true, data: (answers[`${init?.method ?? 'GET'} ${path}`] ?? answers[path.split('?')[0] ?? '']) as never };
  });
});
afterEach(cleanup);

describe('who registers a customer first has him (V3-9, Phase 5.8)', () => {
  it('his own by name, of another broker only who and when; whoever does not sell it sees nothing', async () => {
    await show(<ClaimsCard listingId="l1" />);
    const card = within(screen.getByRole('region', { name: 'Customers registered' }));
    expect(card.getByText('A customer of Hiren Joshi')).toBeTruthy();
    expect(card.getByRole('link').getAttribute('href')).toBe('/app/customers/c9');
    cleanup();
    answers['/broker/claims'] = { may: false, total: 0, items: [] };
    await show(<ClaimsCard listingId="l1" />);
    expect(screen.queryByRole('region')).toBeNull();
    cleanup();
    // Not live any more: the record stays, nobody new.
    answers['/broker/claims'] = { may: true, total: 1, items: [{ id: 'r1', by: 'Hiren Joshi', at, mine: false, customer: null }] };
    await show(<ClaimsCard listingId="l1" open={false} />);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('somebody was first: who and when; a customer without a number can not be chosen', async () => {
    answers['POST /broker/claims'] = { state: 'TAKEN', by: 'Hiren Joshi', at };
    await show(<ClaimsCard listingId="l1" />);
    fireEvent.click(screen.getByRole('button', { name: 'Register a customer' }));
    expect(((await screen.findByRole('radio', { name: /No Number/ })) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await register('Zaver');
    expect(sent).toEqual([{ listingId: 'l1', customerId: 'c1' }]);
    const card = within(screen.getByRole('dialog', { name: 'Somebody was first' }));
    expect(card.getByText(/^Hiren Joshi has registered this customer already/)).toBeTruthy();
    expect(card.getByText(/^24\/12\/2026, /)).toBeTruthy();
  });
});

describe('what a customer looks for, with other brokers (P4 Network, Phase 5.8)', () => {
  it('to whom it went, and one more; nothing written down = write it first', async () => {
    answers['/broker/needs/c1'] = { items: [{ id: 'a1', number: 'AG-00001', name: 'Hiren Joshi', state: 'ACTIVE', at }] };
    answers['/broker/claims/customer/c1'] = { items: [{ id: 'r1', at, property: null }] };
    await show(<CustomerBrokers customer={one} />);
    expect(screen.getByRole('link', { name: /Hiren Joshi/ }).getAttribute('href')).toBe('/app/agreements/a1');
    expect(screen.getByRole('link', { name: 'Send to one more broker' }).getAttribute('href')).toBe('/app/customers/c1/send');
    expect(screen.getByRole('region', { name: 'Registered for' }).textContent).toContain('This property is not there any more');
    cleanup();
    answers['/broker/needs/c1'] = { items: [] };
    answers['/broker/claims/customer/c1'] = { items: [] };
    await show(<CustomerBrokers customer={{ ...one, typeId: null, type: null, bhk: null }} />);
    expect(screen.getByRole('link').getAttribute('href')).toBe('/app/customers/c1/edit');
  });
});
