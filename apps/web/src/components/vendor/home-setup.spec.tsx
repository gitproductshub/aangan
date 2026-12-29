import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HomeSetupScreen } from '../../app/(site)/_site/HomeSetupScreen';
import { takeTap } from '../../app/app/_agreement/then';
import { SetupScreen } from '../../app/app/_find/SetupScreen';
import { type Member, MemberProvider } from '../../app/app/member-context';
import { api } from '../../lib/api';
import { renderWithPrefs } from '../../test-utils';
import { NearServices } from './NearServices';
import type { HomeSetupData } from './setup-picks';
import { SETUP_TAP } from './setup-text';
import type { ShopCard } from './shop-look';

vi.mock('../../lib/api', () => ({ api: vi.fn() }));
const replace = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace }) }));
vi.mock('../Captcha', () => ({ Captcha: ({ onToken }: { onToken: (t: string) => void }) => <button onClick={() => onToken('tok')}>I am human</button> }));
const mocked = vi.mocked(api);
const names = (en: string) => ({ en, hi: null, gu: null });
const city = { id: 'c1', ...names('Junagadh') };
const shop = (id: string, name: string, more: Partial<ShopCard> = {}): ShopCard => ({ id, name, city: 'Junagadh', photo: null, categories: [names('Interior designer')], areas: [], verified: false, rating: null, ...more });
const both = shop('s1', 'Soni Interiors', { verified: true, areas: [names('Zanzarda Road')] });
let data: HomeSetupData;
let near: unknown;
let sent: { path: string; body: unknown }[];
let refuse: string | null;
const asked = (id: string, name: string) => ({ id: `e-${id}`, side: 'out', at: new Date().toISOString(), name, property: null, project: null, toShop: true, shop: { id, name, city: 'Junagadh', photo: null, categories: [names('Paint')] }, words: null, contact: null, visit: null, status: null, fresh: false, phone: '+919876543210', note: null, autoReply: null, rating: null, broker: false });

beforeEach(() => {
  window.sessionStorage.clear();
  window.scrollTo = vi.fn();
  replace.mockReset();
  sent = [];
  refuse = null;
  near = { city, items: [both, shop('s2', 'Vijli')], setup: true };
  data = { city, steps: [{ kind: 'INTERIOR', shops: [both, shop('s2', 'B'), shop('s3', 'C'), shop('s4', 'D')] }, { kind: 'FURNITURE', shops: [both] }, { kind: 'ELECTRIC', shops: [] }, { kind: 'PAINT', shops: [shop('s5', 'Rang')] }] };
  mocked.mockImplementation(async (path, init) => {
    if (init?.method === 'POST') {
      sent.push({ path, body: init.body });
      return (refuse ? { ok: false, status: 409, error: { code: refuse } } : { ok: true, data: [asked('s1', 'Soni Interiors'), asked('s5', 'Rang')] }) as never;
    }
    return { ok: true, data: (path.startsWith('/site/places') ? [city, { id: 'c2', ...names('Rajkot') }] : path.endsWith('/services') ? near : data) as never };
  });
});
afterEach(cleanup);
const settle = () => act(async () => {});
const tap = async (name: string | RegExp, within_ = screen as Pick<typeof screen, 'getByRole'>) => {
  fireEvent.click(within_.getByRole('button', { name }));
  await settle();
};
const step = (name: string) => within(screen.getByRole('region', { name }));
const panel = async () => {
  const member: Member = { id: 'q1', fullName: 'Kiran Vyas', email: 'kiran@example.com', role: 'CUSTOMER', status: 'ACTIVE', sessionKind: 'remembered', demo: null, rowsPerPage: 20 };
  renderWithPrefs(
    <MemberProvider value={member}>
      <SetupScreen />
    </MemberProvider>,
    { locale: 'en' },
  );
  await settle();
};

describe('Home Setup Package (P6, V4-7; Phase 8.6)', () => {
  it('three shops of a kind first, all by a tap; one for each work, a second tap takes it back; who is not responsible', async () => {
    renderWithPrefs(<HomeSetupScreen initial={data} />, { locale: 'en' });
    await settle();
    expect(screen.getByRole('button', { name: 'Choose a shop first' })).toHaveProperty('disabled', true);
    expect(step('Interior').queryByText('D')).toBeNull();
    await tap('Show all 4', step('Interior'));
    expect(step('Electric').getByText('No shop for this in Junagadh yet.')).toBeTruthy();
    await tap(/^D/, step('Interior'));
    await tap(/^B/, step('Interior'));
    expect(within(screen.getByRole('region', { name: 'Your package' })).getByText('B')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Ask this shop' }).getAttribute('href')).toBe('/app/home-setup');
    await tap(/^B/, step('Interior'));
    expect(screen.queryByRole('link', { name: 'Ask this shop' })).toBeNull();
    expect(step('Interior').getByRole('link', { name: 'View shop: Soni Interiors' }).getAttribute('href')).toBe('/vendors/s1');
    expect(screen.getByText(/Aangan is not responsible/)).toBeTruthy();
  });

  it('a shop under two works is asked once; the choice goes along from the website into the panel, and the question opens there', async () => {
    renderWithPrefs(<HomeSetupScreen initial={data} />, { locale: 'en' });
    await settle();
    await tap(/^Soni/, step('Interior'));
    await tap(/^Soni/, step('Furniture'));
    await tap(/^Rang/, step('Paint'));
    fireEvent.click(screen.getByRole('link', { name: 'Ask these 2 shops' }));
    cleanup();
    await panel();
    expect(mocked.mock.calls.some(([path]) => path === '/site/home-setup?city=c1')).toBe(true);
    expect(screen.getByRole('dialog', { name: 'Home Setup Package' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('What do you need?'), { target: { value: 'New flat' } });
    await tap('I am human');
    refuse = 'ENQUIRY_DAY_FULL';
    await tap('Show the numbers');
    expect(screen.getByText('Enough for today. Ask tomorrow.')).toBeTruthy();
    refuse = null;
    await tap('I am human');
    await tap('Show the numbers');
    expect(sent.at(-1)).toEqual({ path: '/enquiries/home-setup', body: { shopIds: ['s1', 's5'], words: 'New flat', captchaToken: 'tok' } });
    expect(screen.getByRole('heading', { name: 'Your shops are asked' })).toBeTruthy();
    expect(document.querySelectorAll('a[href="tel:+919876543210"]')).toHaveLength(4);
    expect(screen.getByRole('link', { name: 'All my enquiries' }).getAttribute('href')).toBe('/app/enquiries?side=out');
    // Again from the start: nothing is chosen, nothing opens by itself.
    await tap('Choose again');
    expect(screen.getByRole('button', { name: 'Choose a shop first' })).toBeTruthy();
    expect(takeTap(SETUP_TAP)).toBeNull();
  });

  it('another city: its own choice and address; a city without shops says so', async () => {
    renderWithPrefs(<HomeSetupScreen initial={data} />, { locale: 'en' });
    await settle();
    fireEvent.change(screen.getByLabelText('City'), { target: { value: 'c2' } });
    expect(replace).toHaveBeenCalledWith('/home-setup?city=c2', { scroll: false });
    cleanup();
    renderWithPrefs(<HomeSetupScreen initial={{ city, steps: data.steps.map((s) => ({ ...s, shops: [] })) }} />, { locale: 'en' });
    expect(screen.getByText('No shop in Junagadh yet')).toBeTruthy();
  });

  it('beside a property: the shops, all of the city, the package; nothing where there is nobody', async () => {
    const show = async (setupHref: ((c: string) => string) | null = (c) => `/home-setup?city=${c}`) => {
      renderWithPrefs(<NearServices listingId="p1" shopHref={(id) => `/vendors/${id}`} setupHref={setupHref} />, { locale: 'en' });
      await settle();
    };
    await show();
    const part = within(screen.getByRole('region', { name: 'Services near this property' }));
    expect(part.getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['/directory?show=vendors&city=c1', '/vendors/s1', '/vendors/s2', '/home-setup?city=c1']);
    cleanup();
    await show(null);
    expect(screen.queryByText('Home Setup Package')).toBeNull();
    cleanup();
    near = { city, items: [], setup: false };
    await show();
    expect(screen.queryByRole('region')).toBeNull();
  });
});
