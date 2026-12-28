import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { rateText, type ShopService } from '../../../components/vendor/shop-look';
import { en } from '../../../i18n/en';
import { api } from '../../../lib/api';
import { location, renderWithPrefs, replace } from '../../../test-utils';
import { MemberProvider } from '../member-context';
import { ServicesScreen } from './ServicesScreen';

vi.mock('../../../lib/api', () => ({ api: vi.fn() }));
const mocked = vi.mocked(api);
const one = (id: string, more: Partial<ShopService> = {}): ShopService => ({ id, name: `Service ${id}`, about: null, rate: 45, unit: 'SQFT', photo: null, picture: null, ...more });
let items: ShopService[];
let sent: [string, unknown][];
const show = async () => {
  renderWithPrefs(
    <MemberProvider value={{ id: 'm1', fullName: 'Kalaben Rathod', email: 'k@example.com', role: 'VENDOR', status: 'ACTIVE', sessionKind: 'remembered', demo: null, rowsPerPage: 20 }}>
      <ServicesScreen />
    </MemberProvider>,
    { locale: 'en' },
  );
  await act(async () => {});
};
const card = () => within(screen.getByRole('dialog'));
const save = () => card().getByRole<HTMLButtonElement>('button', { name: 'Save' });
const type = (label: string, value: string) => fireEvent.change(card().getByLabelText(label), { target: { value } });

beforeEach(() => {
  location.search = '';
  sent = [];
  items = [one('1'), one('2', { rate: null, unit: null })];
  mocked.mockImplementation(async (path, init) => {
    if (init?.method === 'POST') sent.push([path, init.body]);
    return { ok: true, data: init?.method === 'POST' ? { id: '9' } : path === '/vendor/shop' ? { publicId: 's1' } : { items, total: items.length } } as never;
  });
});
afterEach(cleanup);

describe('Services and rates of a vendor (P6; Phase 8.2)', () => {
  it('says a rate the Indian way, or that people have to ask', () => {
    const t = en.site.vendors;
    expect([rateText({ rate: 185_000, unit: 'JOB' }, t), rateText({ rate: 45, unit: 'SQFT' }, t), rateText({ rate: null, unit: null }, t)]).toEqual(['₹1,85,000 for the whole job', '₹45 per sq ft', 'Ask for the price']);
  });

  it('only the name is needed; a rate needs its unit; the words may not have a number of a phone', async () => {
    await show();
    expect(screen.getByRole('link', { name: 'See my shop' }).getAttribute('href')).toBe('/vendors/s1');
    fireEvent.click(screen.getByRole('button', { name: 'Add service' }));
    expect(save().disabled).toBe(true);
    type('Name', 'Wall paint');
    expect(save().disabled).toBe(false);
    type('Rate', '18');
    expect(save().disabled).toBe(true);
    fireEvent.click(card().getByRole('button', { name: 'Sq ft' }));
    type('More about it', 'Call 98250 12345');
    expect(save().disabled).toBe(true);
    type('More about it', ' ');
    fireEvent.click(save());
    await act(async () => {});
    expect(sent).toEqual([['/vendor/services', { name: 'Wall paint', about: null, rate: 18, unit: 'SQFT' }]]);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('opens the card at once from the Plus of the bar; an empty list says what to do', async () => {
    location.search = '?add=1';
    items = [];
    await show();
    expect(screen.getByRole('dialog', { name: 'Add service' })).toBeTruthy();
    expect(replace).toHaveBeenCalledWith('/app/services', { scroll: false });
    expect(screen.getByText('Nothing in your list yet')).toBeTruthy();
  });

  it('deleted with "Undo"', async () => {
    await show();
    fireEvent.click(screen.getByRole('button', { name: 'View: Service 1' }));
    fireEvent.click(card().getByRole('button', { name: 'Delete' }));
    fireEvent.click(card().getByRole('button', { name: 'Delete' }));
    await act(async () => {});
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await act(async () => {});
    expect(sent.map(([path]) => path)).toEqual(['/vendor/services/1/remove', '/vendor/services/1/restore']);
  });
});
