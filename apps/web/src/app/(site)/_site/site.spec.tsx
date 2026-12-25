import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../../../lib/api';
import { location, push, renderWithPrefs } from '../../../test-utils';
import { ContactCard } from './ContactCard';
import { HomeScreen } from './HomeScreen';
import { PropertyCard } from './PropertyCard';
import { SiteHeader } from './SiteHeader';
import { searchPath } from './site-links';
import type { SiteLine } from './site-types';

vi.mock('../../../lib/api', () => ({ api: vi.fn() }));
vi.mock('../../../components/Captcha', () => ({ Captcha: ({ onToken }: { onToken: (t: string) => void }) => <button type="button" onClick={() => onToken('tok')}>I am human</button> }));
const mocked = vi.mocked(api);

const FLAT = '01992000-0000-7000-8000-000000000101';
const LAND = '01992000-0000-7000-8000-000000000105';
const names = (en: string) => ({ en, hi: en, gu: en });
const types = [
  { id: FLAT, form: 'FLAT' as const, ...names('Flat') },
  { id: LAND, form: 'LAND' as const, ...names('Farm land') },
];
const line = { id: 'p1', purpose: 'SELL', typeId: FLAT, form: 'FLAT', type: names('Flat'), city: names('Junagadh'), area: names('Zanzarda Road'), size: 1250, unit: 'SQFT', price: 8_500_000, bhk: 3, cover: null, by: 'STAFF' } as unknown as SiteLine;

afterEach(cleanup);
beforeEach(() => {
  mocked.mockReset();
  push.mockReset();
  location.pathname = '/property/1';
});

describe('start page of the website', () => {
  it('shows the newest properties with their price and who listed them; without one the part is not there', () => {
    const { unmount } = renderWithPrefs(<HomeScreen initial={{ newest: [line], types }} />);
    const card = screen.getByRole('link', { name: /Zanzarda Road/ });
    expect(card.getAttribute('href')).toBe('/property/p1');
    expect(card.textContent).toContain('₹85 L');
    expect(card.textContent).toContain('Listed by Aangan');
    unmount();
    renderWithPrefs(<HomeScreen initial={{ newest: [], types }} />);
    expect(screen.queryByRole('heading', { name: 'New properties' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'See all' })).toBeNull();
  });

  it('a rent has its price for a month; a photo that does not come gives way to the picture of its kind', () => {
    const { container } = renderWithPrefs(<PropertyCard line={{ ...line, purpose: 'RENT', price: 35_000, cover: 'https://files.example/1.webp', by: null }} />);
    expect(container.textContent).toContain('₹35,000 / mo');
    expect(container.textContent).not.toContain('Listed by');
    fireEvent.error(container.querySelector('img') as Element);
    expect(container.querySelector('img')).toBeNull();
  });

  it('the search takes only what was chosen; land is not offered on rent, the budgets change with buy or rent', () => {
    renderWithPrefs(<HomeScreen initial={{ newest: [], types }} />);
    fireEvent.change(screen.getByLabelText('Property type'), { target: { value: LAND } });
    fireEvent.change(screen.getByLabelText('Budget'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    expect(push).toHaveBeenLastCalledWith(`/properties?for=SELL&type=${LAND}&min=5000000&max=10000000`);
    fireEvent.click(screen.getByRole('button', { name: 'Rent' }));
    expect(screen.queryByRole('option', { name: 'Farm land' })).toBeNull();
    expect(screen.getByRole('option', { name: 'Under ₹10,000' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('City or area'), { target: { value: '  362001 ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    expect(push).toHaveBeenLastCalledWith('/properties?for=RENT&q=362001');
    expect(searchPath('SELL', { near: '1' })).toBe('/properties?for=SELL&near=1');
  });

  it('the header: a visitor gets Register and Log in, a member "My panel"; a property belongs to "Properties"', () => {
    const { unmount, container } = renderWithPrefs(<SiteHeader loggedIn={false} />);
    expect(screen.getAllByRole('link', { name: 'Register' })[0]?.getAttribute('href')).toBe('/register');
    expect(screen.getAllByRole('link', { name: 'List property free' })[0]?.getAttribute('href')).toBe('/register');
    expect(container.querySelector('[aria-current=page]')?.textContent).toBe('Properties');
    unmount();
    renderWithPrefs(<SiteHeader loggedIn />);
    expect(screen.queryByRole('link', { name: 'Register' })).toBeNull();
    expect(screen.getAllByRole('link', { name: 'My panel' })[0]?.getAttribute('href')).toBe('/app');
    expect(screen.getAllByRole('link', { name: 'List property free' })[0]?.getAttribute('href')).toBe('/app/listings/add');
  });
});

describe('"Contact us"', () => {
  const none = { phone: null, whatsapp: null };
  const write = () => {
    fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Kiran Vyas' } });
    fireEvent.change(screen.getByLabelText('Phone number'), { target: { value: '9876543210' } });
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'I want to sell my shop.' } });
    fireEvent.click(screen.getByRole('button', { name: 'I am human' }));
  };

  it('Call, WhatsApp and the time only where Aangan has set its number', () => {
    const { unmount } = renderWithPrefs(<ContactCard initial={none} />);
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.queryByText(/Support:/)).toBeNull();
    unmount();
    renderWithPrefs(<ContactCard initial={{ phone: '+919000000000', whatsapp: '+919000000001' }} />);
    expect(screen.getByRole('link', { name: 'Call' }).getAttribute('href')).toBe('tel:+919000000000');
    expect(screen.getByRole('link', { name: 'WhatsApp' }).getAttribute('href')).toBe('https://wa.me/919000000001');
    expect(screen.getAllByText(/^Support:/)).toHaveLength(2);
  });

  it('a hint under a wrong field after leaving it; Send only when everything is right', () => {
    renderWithPrefs(<ContactCard initial={none} />);
    const send = screen.getByRole('button', { name: 'Send' }) as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    const name = screen.getByLabelText('Your name');
    fireEvent.change(name, { target: { value: 'R2' } });
    expect(screen.queryByText(/letters only/)).toBeNull();
    fireEvent.blur(name);
    expect(screen.getByText(/letters only/)).toBeTruthy();
    write();
    expect(screen.queryByText(/letters only/)).toBeNull();
    expect(send.disabled).toBe(false);
  });

  it('sends it once; a full day says so and keeps the words', async () => {
    mocked.mockResolvedValueOnce({ ok: false, status: 429, error: { code: 'MESSAGE_DAY_FULL' } } as never);
    renderWithPrefs(<ContactCard initial={none} />);
    write();
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect((await screen.findAllByRole('alert')).length).toBe(1);
    expect((screen.getByLabelText('Message') as HTMLTextAreaElement).value).toBe('I want to sell my shop.');
    fireEvent.click(screen.getByRole('button', { name: 'I am human' }));
    mocked.mockResolvedValueOnce({ ok: true, status: 204 } as never);
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(screen.getByText('Your message has reached us')).toBeTruthy());
    expect(mocked).toHaveBeenLastCalledWith('/site/message', { method: 'POST', body: { name: 'Kiran Vyas', phone: '9876543210', text: 'I want to sell my shop.', captchaToken: 'tok' } });
  });
});
