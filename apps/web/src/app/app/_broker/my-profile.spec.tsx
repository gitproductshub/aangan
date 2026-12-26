import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../../../lib/api';
import { renderWithPrefs } from '../../../test-utils';
import { MyProfile } from './MyProfile';

vi.mock('../../../lib/api', () => ({ api: vi.fn() }));
const mocked = vi.mocked(api);
const empty = { publicId: null, name: 'Bharat Mehta', city: 'Junagadh', office: null, address: null, years: null, photo: null, picture: null, areaIds: [], sold: 0, choices: Array.from({ length: 22 }, (_, i) => ({ id: `a${i}`, en: `Area ${i}`, hi: null, gu: null })) };
let answer: object;
let sent: unknown[];
const show = async () => {
  renderWithPrefs(<MyProfile />, { locale: 'en' });
  await act(async () => {});
};
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const save = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Save profile' });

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

describe('My profile of a broker (Phase 5.1)', () => {
  it('says what is missing, takes only digits as years and no number in the office; then it is saved', async () => {
    await show();
    expect(screen.getByText('Not on the website yet. Fill in office and experience.')).toBeTruthy();
    expect(screen.getByText('Missing: Name of your office, Years of experience')).toBeTruthy();
    type('Name of your office', 'Call 98250 12345');
    fireEvent.blur(screen.getByLabelText('Name of your office'));
    expect(screen.getByRole('alert').textContent).toBe('2 to 60 letters, no phone number or email.');
    expect(save().disabled).toBe(true);
    type('Name of your office', 'Mehta Estate');
    type('Years of experience', '1a2');
    fireEvent.click(screen.getByRole('button', { name: 'Area 3' }));
    expect(screen.getByText('1 chosen')).toBeTruthy();
    expect(save().disabled).toBe(false);
    answer = { ...empty, publicId: 'p1', office: 'Mehta Estate', years: 12, areaIds: ['a3'] };
    fireEvent.click(save());
    await act(async () => {});
    expect(sent).toEqual([{ office: 'Mehta Estate', years: 12, address: null, areaIds: ['a3'] }]);
    expect(screen.getByRole('link', { name: 'See my page' }).getAttribute('href')).toBe('/brokers/p1');
    // Saved: nothing to save any more.
    expect(save().disabled).toBe(true);
  });

  it('at most 20 areas; without areas of the city it says so', async () => {
    await show();
    for (let i = 0; i < 20; i++) fireEvent.click(screen.getByRole('button', { name: `Area ${i}` }));
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Area 20' }).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Area 0' }));
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Area 20' }).disabled).toBe(false);
    cleanup();
    answer = { ...empty, choices: [] };
    await show();
    expect(screen.getByText(/No areas of your city/)).toBeTruthy();
  });
});
