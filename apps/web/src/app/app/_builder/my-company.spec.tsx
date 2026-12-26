import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../../../lib/api';
import { renderWithPrefs } from '../../../test-utils';
import { MemberProvider } from '../member-context';
import { MyCompany } from './MyCompany';

vi.mock('../../../lib/api', () => ({ api: vi.fn() }));
const mocked = vi.mocked(api);
const empty = { publicId: null, name: null, since: null, about: null, address: null, city: 'Junagadh', logo: null, banner: null, rera: { verified: null, waiting: null, refused: null } };
let answer: object;
let sent: unknown[];
const show = async () => {
  renderWithPrefs(
    <MemberProvider value={{ role: 'BUILDER', status: 'ACTIVE' } as never}>
      <MyCompany />
    </MemberProvider>,
    { locale: 'en' },
  );
  await act(async () => {});
};
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const save = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Save company' });

beforeEach(() => {
  answer = empty;
  sent = [];
  mocked.mockImplementation(async (_path, init) => {
    if (init?.method !== 'POST') return { ok: true, data: answer } as never;
    sent.push(init.body);
    return { ok: true, data: undefined } as never;
  });
});
afterEach(cleanup);

describe('My company of a builder (Phase 6.1)', () => {
  it('says what is missing; no number in the words, only a real year; then it is saved', async () => {
    await show();
    expect(screen.getByText('Missing: Name of the company, Working since')).toBeTruthy();
    type('Name of the company', 'Call 98250 12345');
    fireEvent.blur(screen.getByLabelText('Name of the company'));
    expect(screen.getByRole('alert').textContent).toBe('2 to 80 letters, no phone number or email.');
    type('Name of the company', 'Shanti Developers');
    type('Working since which year?', '20a50');
    expect(screen.getByLabelText<HTMLInputElement>('Working since which year?').value).toBe('2050');
    expect(save().disabled).toBe(true);
    type('Working since which year?', '2008');
    type('About the company', ' Flats.\nShops. ');
    expect(save().disabled).toBe(false);
    await act(async () => void fireEvent.click(save()));
    expect(sent).toEqual([{ name: 'Shanti Developers', since: 2008, about: 'Flats.\nShops.', address: null }]);
  });

  it('shows the page as everybody sees it: the badge only with the checked number', async () => {
    answer = { ...empty, publicId: 'p1', name: 'Shanti Developers', since: 2008, rera: { verified: null, waiting: 'PR/GJ/1', refused: null } };
    await show();
    expect(screen.queryByText('RERA verified')).toBeNull();
    cleanup();
    answer = { ...answer, rera: { verified: 'PR/GJ/1', waiting: null, refused: null } };
    await show();
    expect(screen.getByText('RERA verified')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'See the page' }).getAttribute('href')).toBe('/builders/p1');
    expect(save().disabled).toBe(true);
  });
});
