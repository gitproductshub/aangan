import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { en } from '../../../i18n/en';
import { api } from '../../../lib/api';
import { mayLook } from '../../../lib/look';
import { renderWithPrefs } from '../../../test-utils';
import { LookHome } from '../_care/LookPages';
import { type Member, MemberProvider } from '../member-context';
import { AgreementRules } from './AgreementRules';
import { backLines, factText } from './audit-text';
import { PrivateDataScreen } from './PrivateDataScreen';

vi.mock('../../../lib/api', () => ({ api: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => '/app/settings/broker-data' }));
const mocked = vi.mocked(api);
const t = en.privateData;
const admin: Member = { id: 'a', fullName: 'Admin', email: 'a@example.com', role: 'SUPER_ADMIN', status: 'ACTIVE', sessionKind: 'admin', demo: null, rowsPerPage: 20 };
const ID = '7b0c4c0e-0000-4000-8000-000000000001';
const serve = (answers: Record<string, unknown>) => mocked.mockImplementation((path) => Promise.resolve({ ok: true, data: structuredClone(answers[path.split('?')[0] ?? '']) } as never));
const show = async (ui: React.ReactElement, member = admin) => {
  renderWithPrefs(<MemberProvider value={member}>{ui}</MemberProvider>, { locale: 'en' });
  await act(async () => {});
};
const button = (name: string | RegExp) => screen.getAllByRole<HTMLButtonElement>('button', { name })[0]!;
const dialog = () => within(screen.getByRole('dialog'));
const say = async (go: string) => {
  fireEvent.change(dialog().getByRole('textbox', { name: 'Reason' }), { target: { value: 'Letter of the police' } });
  await act(async () => fireEvent.click(dialog().getByRole('button', { name: go })));
};
beforeEach(() => {
  mocked.mockReset();
  window.matchMedia = vi.fn().mockImplementation(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
});
afterEach(cleanup);

describe('broker private data (V3-10)', () => {
  it('off: says that nobody sees it, and that this is the default', async () => {
    serve({ '/admin/private-data': { on: false, all: false, brokers: [] } });
    await show(<PrivateDataScreen />);
    expect(screen.getAllByText(t.offNow).length).toBeGreaterThan(0);
    expect(screen.getByText(en.reset.same)).toBeTruthy();
    fireEvent.click(button(t.everyone));
    await say(t.everyone);
    expect(mocked).toHaveBeenCalledWith('/admin/private-data', { method: 'POST', body: { on: true, all: true, ids: [], reason: 'Letter of the police' } });
  });

  it('the last chosen one taken off = off again', async () => {
    serve({ '/admin/private-data': { on: true, all: false, brokers: [{ id: ID, name: 'Ratilal Vaghela', city: null }] } });
    await show(<PrivateDataScreen />);
    fireEvent.click(button(/Ratilal Vaghela/));
    fireEvent.click(dialog().getByRole('button', { name: t.remove }));
    await say(t.remove);
    expect(mocked).toHaveBeenCalledWith('/admin/private-data', { method: 'POST', body: { on: false, all: false, ids: [], reason: 'Letter of the police' } });
  });

  it('only a private look opens the private pages, and never a form', async () => {
    const open = ['/app/customers', `/app/customers/${ID}`, '/app/deals', '/app/deals/commission', '/app/diary', '/app/diary/contacts', `/app/diary/property/${ID}`, '/app/diary/files'];
    const never = ['/app/customers/add', `/app/customers/${ID}/edit`, '/app/deals/add', '/app/diary/contacts/import', '/app/diary/property/add', `/app/agreements/${ID}`, '/app/account'];
    for (const path of open) expect([path, mayLook(path), mayLook(path, {}), mayLook(path, { private: true })]).toEqual([path, false, false, true]);
    for (const path of never) expect([path, mayLook(path, { private: true })]).toEqual([path, false]);
    await show(<LookHome />, { ...admin, role: 'BROKER', look: { until: new Date(Date.now() + 60_000).toISOString(), private: true } });
    expect(screen.getByRole('heading', { name: en.look.privateHome[0] })).toBeTruthy();
    expect(screen.getByRole('link', { name: en.panelMenu.diary })).toBeTruthy();
  });
});

describe('rules for agreements', () => {
  const line = { en: 'Aangan is not responsible for any money.', hi: 'आंगन किसी पैसे के लिए ज़िम्मेदार नहीं है।', gu: 'આંગણ કોઈ પૈસા માટે જવાબદાર નથી.' };
  it('the line of Aangan can never be empty in one language', async () => {
    serve({ '/admin/agreement-rules': { days: 7, line, off: [], defaults: { days: 7, line, off: [] } } });
    await show(<AgreementRules />);
    const r = en.agreementRules;
    fireEvent.change(screen.getByLabelText(r.langs.hi), { target: { value: '  ' } });
    expect(screen.getByRole('alert').textContent).toBe(r.lineHint);
    expect(button(r.lineSave).disabled).toBe(true);
    expect(button(r.kindsSave).disabled).toBe(true);
  });
  it('the change log says it in words, and what "put it back" does', () => {
    const off = { what: 'kindOff', role: null, from: null, to: 'NETWORK' } as const;
    expect(factText(en, off, 'en')).toBe('Agreement off: Broker Network');
    expect(backLines(en, [off], 'en')).toEqual(['Agreement on: Broker Network']);
    expect(factText(en, { what: 'answerDays', role: null, from: '7', to: '1' }, 'en')).toBe('Days to answer: 7 days → 1 day');
    expect(factText(en, { what: 'privateBrokers', role: null, from: '2', to: 'all' }, 'en')).toBe('Brokers: 2 → All brokers');
  });
});
