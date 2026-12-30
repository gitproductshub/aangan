import { NEWS_CHOICES } from '@aangan/validation';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { en } from '../../../i18n/en';
import { gu } from '../../../i18n/gu';
import { hi } from '../../../i18n/hi';
import { api } from '../../../lib/api';
import { pushOn, pushState } from '../../../lib/push';
import { renderWithPrefs } from '../../../test-utils';
import { MemberProvider } from '../member-context';
import { Bell } from './Bell';
import { NewsChoices } from './NewsChoices';
import { NewsList } from './NewsList';
import { NewsStrip } from './NewsStrip';

vi.mock('../../../lib/api', () => ({ api: vi.fn() }));
vi.mock('../../../lib/push', () => ({ isPhone: () => true, neverAsked: () => true, pushState: vi.fn(), pushOn: vi.fn(), pushOff: vi.fn(), keepPush: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => '/app/notifications' }));
const mocked = vi.mocked(api);
const t = en.news;
const ok = (data: unknown) => ({ ok: true, data }) as never;
const as = (role: string, node: React.ReactNode) => renderWithPrefs(<MemberProvider value={{ role, status: 'ACTIVE' } as never}>{node}</MemberProvider>, { locale: 'en' });
const answers = (by: Record<string, unknown>) => mocked.mockImplementation((path) => Promise.resolve(ok(Object.entries(by).find(([start]) => path.startsWith(start))?.[1] ?? null)));

beforeEach(() => {
  localStorage.clear();
  mocked.mockReset();
  vi.mocked(pushState).mockResolvedValue('OFF');
});
afterEach(cleanup);

describe('news (Phase 10.1)', () => {
  it('the bell says how many are new', () => {
    as('BROKER', <Bell unread={120} />);
    expect(screen.getByRole('link', { name: 'Notifications (120)' }).textContent).toBe('99+');
  });

  it('the list: one line opens its page, day by day; an empty one says what will stand here', async () => {
    const item = { id: 'n1', kind: 'ENQUIRY.NEW', title: 'New enquiry', text: 'Somebody asked you.', link: '/app/enquiries/7', createdAt: '2026-01-05T08:00:00.000Z', read: false };
    answers({ '/news?': { items: [item, { ...item, id: 'n2', createdAt: '2026-01-04T08:00:00.000Z', read: true }], total: 2, nextCursor: null } });
    as('BROKER', <NewsList />);
    await act(async () => {});
    expect(screen.getAllByRole('heading').map((h) => h.textContent)).toEqual(['05/01/2026', '04/01/2026']);
    expect(screen.getAllByRole('link', { name: 'New enquiry' })[0]?.getAttribute('href')).toBe('/app/enquiries/7');
    cleanup();
    answers({ '/news?': { items: [], total: 0, nextCursor: null } });
    as('BROKER', <NewsList />);
    await act(async () => {});
    expect(screen.getByText(t.none)).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: t.readAll }).disabled).toBe(true);
  });

  it('account and agreements have no switch; a refused change goes back', async () => {
    answers({ '/news/numbers': { unread: 0, key: 'k', device: null }, '/news/choices': { off: ['SUPPORT'] } });
    as('BROKER', <NewsChoices />);
    await act(async () => {});
    expect(screen.getAllByText(t.always)).toHaveLength(2);
    expect(screen.queryByRole('switch', { name: t.groups.ACCOUNT[0] })).toBeNull();
    const support = () => screen.getByRole('switch', { name: t.groups.SUPPORT[0] }).getAttribute('aria-checked');
    expect(support()).toBe('false');
    mocked.mockResolvedValue({ ok: false, status: 500, error: { code: 'FAIL' } } as never);
    fireEvent.click(screen.getByRole('switch', { name: t.groups.SUPPORT[0] }));
    expect(support()).toBe('true');
    await act(async () => {});
    expect(mocked).toHaveBeenLastCalledWith('/news/choices', { method: 'POST', body: { off: [] } });
    expect(support()).toBe('false');
    expect(screen.getByText(t.failed)).toBeTruthy();
  });

  it('a phone that said no: how to undo it, no dead switch', async () => {
    vi.mocked(pushState).mockResolvedValue('BLOCKED');
    answers({ '/news/numbers': { unread: 0, key: 'k', device: null }, '/news/choices': { off: [] } });
    as('CUSTOMER', <NewsChoices />);
    await act(async () => {});
    expect(screen.getByText(t.blockedSub)).toBeTruthy();
    expect(screen.queryByRole('switch', { name: t.show })).toBeNull();
  });

  it('Home: "Later" is remembered; the browser is only asked from the tap', () => {
    as('BROKER', <NewsStrip push="k" />);
    expect(pushOn).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: t.later }));
    expect(screen.queryByText(t.strip)).toBeNull();
    cleanup();
    as('BROKER', <NewsStrip push="k" />);
    expect(screen.queryByText(t.strip)).toBeNull();
  });

  it('every kind that can be switched has its name and its line, in 3 languages', () => {
    for (const m of [en, hi, gu]) for (const group of NEWS_CHOICES) expect(m.news.groups[group].every(Boolean), group).toBe(true);
  });
});
