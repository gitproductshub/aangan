import { SUPPORT } from '@aangan/validation';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { en } from '../../../i18n/en';
import { api } from '../../../lib/api';
import { lastError, noteError } from '../../../lib/last-error';
import { daysText, nowText, timesText } from '../../../lib/support-hours';
import { renderWithPrefs } from '../../../test-utils';
import { ReportProblem } from './ReportProblem';
import { categoryOf, ticketWrong, topicOf } from './support-types';

vi.mock('../../../lib/api', () => ({ api: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => '/app' }));
const mocked = vi.mocked(api);
const t = en.support;
/** The space in "7:00 PM" does not break the line. */
const plain = (text: string) => text.replace(/\s/g, ' ');
const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });

beforeEach(() => {
  mocked.mockReset();
  mocked.mockResolvedValue({ ok: true, data: { id: 't1', number: 1042, messageId: 'm1', answerBy: '2026-12-30T08:30:00.000Z' } } as never);
});
afterEach(cleanup);

describe('help of a member (Phase 9.2)', () => {
  it('says whether somebody answers now, and else when support opens', () => {
    expect(plain(nowText(en.supportHours, SUPPORT, new Date('2026-12-29T06:00:00Z')))).toBe('Support is open now, till 7:00 PM');
    // Saturday evening: Monday morning.
    expect(plain(nowText(en.supportHours, SUPPORT, new Date('2027-01-02T14:00:00Z')))).toBe('Closed now. Opens 04/01/2027, 10:00 AM');
  });

  it('says the hours Super Admin has set, in words (Phase 10.10)', () => {
    const h = en.supportHours;
    expect(plain(timesText(h, SUPPORT, 'en'))).toBe('Monday to Saturday, 10:00 AM to 7:00 PM');
    expect(plain(timesText(h, { opens: 0, closes: 24, days: [0, 1, 2, 3, 4, 5, 6] }, 'en'))).toBe('Every day, day and night');
    expect(daysText(h, [6, 1, 3], 'en', 'short')).toBe('Mon, Wed, Sat');
    expect(daysText(h, [2, 1], 'en')).toBe('Monday, Tuesday');
    expect(plain(nowText(h, { opens: 8, closes: 12, days: [0] }, new Date('2026-12-29T06:00:00Z')))).toBe('Closed now. Opens 03/01/2027, 8:00 AM');
  });

  it('guesses from the page what it is about, and which questions stand first', () => {
    expect(['/app/listings/7', '/app/plan', '/app/account', '/app/loan'].map(categoryOf)).toEqual(['LISTING', 'PAYMENT', 'LOGIN', null]);
    expect(['/app/find', '/app/shop', '/app/diary/files', '/app'].map(topicOf)).toEqual(['FIND', 'SHOP', 'PRIVATE', null]);
    expect(ticketWrong(t, 'TICKET_DAY_FULL')).toBe('Enough for today. Please call us.');
    expect(ticketWrong(t, 'SOMETHING')).toBe(t.wrong.FAIL);
  });

  it('a report: subject and words are needed; page, app version and the last error go along; the ticket number comes back', async () => {
    noteError(400, { errorId: 'notthisone' });
    expect(lastError()).toBeUndefined();
    noteError(500, { errorId: 'ab12cd34ef' });
    renderWithPrefs(<ReportProblem page="/app/loan" onClose={vi.fn()} />, { locale: 'en' });
    expect(button(t.send).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(t.words), { target: { value: 'The page stays white' } });
    expect(button(t.send).disabled).toBe(true);
    fireEvent.click(button(t.kinds.OTHER));
    fireEvent.click(button(t.send));
    await act(async () => {});
    expect(mocked).toHaveBeenCalledWith('/my-tickets', { method: 'POST', body: { category: 'OTHER', words: 'The page stays white', page: '/app/loan', errorCode: 'ab12cd34ef', appVersion: 'dev' } });
    expect(screen.getByRole('heading', { name: 'Ticket 1042' })).toBeTruthy();
    expect(screen.getByRole('link', { name: t.see }).getAttribute('href')).toBe('/app/my-tickets/t1');
  });

  it('from a page that Aangan never sees no picture can go', () => {
    renderWithPrefs(<ReportProblem page="/app/diary/contacts" onClose={vi.fn()} />, { locale: 'en' });
    expect(screen.queryByRole('button', { name: t.picture })).toBeNull();
    expect(screen.getByText(t.noPicture)).toBeTruthy();
  });

  it('not sent: the card stays with everything in it and says so in one line', async () => {
    mocked.mockResolvedValue({ ok: false, status: 429, error: { code: 'TICKET_DAY_FULL' } } as never);
    renderWithPrefs(<ReportProblem page="/app/plan" onClose={vi.fn()} />, { locale: 'en' });
    fireEvent.change(screen.getByLabelText(t.words), { target: { value: 'My plan is wrong' } });
    fireEvent.click(button(t.send));
    await act(async () => {});
    expect(screen.getByRole('alert').textContent).toContain('Enough for today');
    expect(screen.getByLabelText<HTMLTextAreaElement>(t.words).value).toBe('My plan is wrong');
  });
});
