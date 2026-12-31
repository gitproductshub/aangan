import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DOWNLOAD_KINDS } from '@aangan/validation';
import { MESSAGES } from '../../../i18n/messages';
import { addDays, todayDay } from '../../../lib/date';
import { renderWithPrefs } from '../../../test-utils';
import { DownloadScreen } from './DownloadScreen';
import { type DownloadRows, sheetOf } from './download-rows';

const AT = '2026-12-31T18:35:00.000Z';
const flat = { en: 'Flat', hi: 'फ्लैट', gu: null };
const road = { en: 'Mu Road', hi: null, gu: null };
const kiran = { name: 'Kiran Joshi', role: 'CUSTOMER', phone: '+91 98250 22222' };
const hitesh = { name: 'Hitesh Broker', role: 'BROKER', phone: '+91 98250 11111' };
const rows: DownloadRows = {
  members: [{ name: 'Kiran Joshi', role: 'CUSTOMER', city: null, phone: '+91 98250 22222', email: 'k@example.com', state: 'ACTIVE', at: AT, demoEndsAt: null }],
  listings: [{ type: flat, purpose: 'SELL', bhk: 3, size: 1000, unit: 'SQFT', area: road, city: null, price: 4_500_000, state: 'LIVE', owner: hitesh, at: AT, liveUntil: null }],
  projects: [{ name: 'Shanti Heights', company: 'Shanti Homes', owner: hitesh, area: road, city: null, state: 'WAITING', at: AT, approvedAt: null }],
  leads: [{ about: 'listing', thing: { type: flat, area: road, name: null }, from: kiran, to: hitesh, state: 'NEW', visitAt: null, at: AT }],
  agreements: [{ number: 'AG-000007', kind: 'OWNER_BROKER', thing: { type: flat, area: road, name: null }, from: 'Kiran Joshi', to: 'Hitesh Broker', state: 'ACTIVE', at: AT, acceptedAt: AT, validUntil: null }],
  tickets: [{ number: 12, name: 'Kiran Joshi', phone: null, category: 'LOGIN', priority: 'NORMAL', state: 'NEW', at: AT, answeredAt: null, closedAt: null, stars: 5 }],
  complaints: [{ kind: 'LISTING', reason: 'FAKE', from: 'Kiran Joshi', about: null, outcome: 'HIDDEN', at: AT, doneAt: AT }],
  changes: [{ at: AT, action: 'member.suspend', by: null, on: null, reason: 'Bad words', facts: [] }],
};
const ask = (count: number) => {
  const asked: { url: string; body?: unknown }[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    asked.push({ url: decodeURIComponent(String(url)), ...(init?.body ? { body: JSON.parse(String(init.body)) } : {}) });
    return new Response(JSON.stringify(init?.method === 'POST' ? { rows: rows.members } : { count, most: 5000 }));
  });
  return asked;
};

describe('Download data (Phase 10.14)', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('every kind has a name over each column and its words in all three languages; the day is the one in India', () => {
    for (const locale of ['en', 'hi', 'gu'] as const)
      for (const what of DOWNLOAD_KINDS) {
        const [head, line, ...more] = sheetOf(what, rows[what], MESSAGES[locale], locale);
        expect(more, what).toEqual([]);
        expect(line?.length, what).toBe(head?.length);
        for (const c of [...(head ?? []), ...(line ?? [])]) if (typeof c === 'string') expect(c, `${locale} ${what}`).not.toMatch(/undefined|null|T\d\d:|^[A-Z_]{5,}$/);
      }
    expect(sheetOf('listings', rows.listings, MESSAGES.en, 'en')[1]).toEqual(['3 BHK Flat', 'Sell', '1,000 sq ft', 'Mu Road', null, 4_500_000, 'Live', 'Hitesh Broker', 'Broker', '+91 98250 11111', '01/01/2027', null]);
    expect(sheetOf('leads', rows.leads, MESSAGES.en, 'en')[1]?.[0]).toBe('01/01/2027, 12:05\u00a0AM');
  });

  it('asks how many lines there are, again for every choice, and sends the same choice with the reason', async () => {
    const asked = ask(345);
    renderWithPrefs(<DownloadScreen />, { locale: 'en' });
    expect(await screen.findByText('345 lines')).toBeTruthy();
    const today = todayDay();
    expect(asked[0]?.url).toContain(`what=members&from=${today.slice(0, 7)}-01&to=${today}`);
    fireEvent.click(screen.getByRole('button', { name: 'Last month' }));
    await waitFor(() => expect(asked.at(-1)?.url).toContain(`to=${addDays(`${today.slice(0, 7)}-01`, -1)}`));
    fireEvent.change(screen.getByRole('combobox', { name: 'Which members?' }), { target: { value: 'BROKER' } });
    await waitFor(() => expect(asked.at(-1)?.url).toContain('role=BROKER'));
    fireEvent.click(await screen.findByRole('button', { name: 'PDF' }));
    const print = vi.spyOn(window, 'print').mockImplementation(() => {});
    await screen.findByText('345 lines');
    fireEvent.click(screen.getByRole('button', { name: 'Download' }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'For the tax adviser' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Download' }).at(-1) as HTMLElement);
    await waitFor(() => expect(print).toHaveBeenCalledOnce());
    expect(asked.at(-1)?.body).toMatchObject({ what: 'members', role: 'BROKER', reason: 'For the tax adviser' });
    expect(document.querySelector('table')?.textContent).toContain('k@example.com');
    // Another kind has no role.
    fireEvent.click(screen.getByRole('button', { name: 'Tickets' }));
    await waitFor(() => expect(asked.at(-1)?.url).toContain('what=tickets'));
    expect(asked.at(-1)?.url).not.toContain('role=');
  });

  it('nothing there, or too much: the button stays off and says why', async () => {
    ask(0);
    const { unmount } = renderWithPrefs(<DownloadScreen />, { locale: 'en' });
    expect(await screen.findByText('Nothing in these days.')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Download' }) as HTMLButtonElement).disabled).toBe(true);
    unmount();
    ask(5001);
    renderWithPrefs(<DownloadScreen />, { locale: 'en' });
    expect(await screen.findByText('More than 5,000 lines. Choose fewer days.')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Download' }) as HTMLButtonElement).disabled).toBe(true);
  });
});
