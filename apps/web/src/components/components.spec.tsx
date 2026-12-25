import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { MESSAGES } from '../i18n/messages';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { refresh, renderWithPrefs } from '../test-utils';
import { BackToTop } from './BackToTop';
import { Button } from './Button';
import { Chip } from './Chip';
import { EmailField } from './EmailField';
import { EmptyState } from './EmptyState';
import { LanguageSwitch } from './LanguageSwitch';
import { OptionGroup } from './OptionGroup';
import { pageItems } from './pages';
import { ListFooter } from './ListFooter';
import { Pagination } from './Pagination';
import { PhoneField } from './PhoneField';
import { SkeletonList } from './Skeleton';
import { Table } from './Table';
import { TextField } from './TextField';
import { ThemeToggle } from './ThemeToggle';
import { TOAST_MS, useToast } from './Toast';

function clearCookies() {
  for (const c of document.cookie.split(';')) {
    const name = c.split('=')[0]?.trim();
    if (name) document.cookie = `${name}=; Max-Age=0; Path=/`;
  }
}

beforeEach(() => {
  window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
  clearCookies();
  refresh.mockClear();
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.removeAttribute('data-text');
});
afterEach(cleanup);

describe('pageItems', () => {
  it('shows all pages up to 5', () => {
    expect(pageItems(2, 3)).toEqual([1, 2, 3]);
    expect(pageItems(1, 5)).toEqual([1, 2, 3, 4, 5]);
  });
  it('shows first, neighbours, last with gaps for many pages', () => {
    expect(pageItems(6, 20)).toEqual([1, 'gap', 5, 6, 7, 'gap', 20]);
    expect(pageItems(1, 20)).toEqual([1, 2, 'gap', 20]);
    expect(pageItems(20, 20)).toEqual([1, 'gap', 19, 20]);
  });
});

describe('ListFooter', () => {
  const pager = { page: 1, pages: 1, from: 1, to: 7, total: 7, onPage: () => {}, rows: 20, choices: [10, 20, 50, 100], onRows: () => {} };
  it('shows the page number also when there is only one page; the arrows are off', () => {
    renderWithPrefs(<ListFooter {...pager} />);
    expect(screen.getByRole('button', { name: 'Page 1' }).getAttribute('aria-current')).toBe('page');
    expect(screen.getAllByRole('button').map((b) => (b as HTMLButtonElement).disabled)).toEqual([true, false, true]);
  });
  it('23 members, 10 per page: pages 1, 2, 3', () => {
    renderWithPrefs(<ListFooter {...pager} pages={3} to={10} total={23} rows={10} />);
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['', '1', '2', '3', '']);
  });
});

describe('Pagination', () => {
  it('marks the current page and moves to the next one', () => {
    const onChange = vi.fn();
    renderWithPrefs(<Pagination page={1} total={3} onChange={onChange} />);
    expect(screen.getByRole('button', { name: 'Page 1' }).getAttribute('aria-current')).toBe('page');
    expect((screen.getByRole('button', { name: 'Previous' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(onChange).toHaveBeenCalledWith(2);
    expect(screen.getByText('Page 1 of 3')).toBeTruthy();
  });
  it('is hidden when there is only one page', () => {
    const { container } = renderWithPrefs(<Pagination page={1} total={1} onChange={() => {}} />);
    expect(container.querySelector('nav')).toBeNull();
  });
  it('speaks the current language', () => {
    renderWithPrefs(<Pagination page={2} total={3} onChange={() => {}} />, { locale: 'gu' });
    expect(screen.getByRole('button', { name: 'પાછળ' })).toBeTruthy();
    expect(screen.getByText('પેજ 2 / 3')).toBeTruthy();
  });
});

describe('LanguageSwitch', () => {
  it('opens the menu with 3 languages and switches to Hindi', () => {
    renderWithPrefs(<LanguageSwitch />);
    const button = screen.getByRole('button', { name: 'Language' });
    expect(button.textContent).toBe('EN');
    fireEvent.click(button);
    const items = screen.getAllByRole('menuitemradio');
    expect(items.map((i) => i.textContent)).toEqual(['English✓', 'हिंदी', 'ગુજરાતી']);
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'हिंदी' }));
    expect(document.cookie).toContain('aangan_lang=hi');
    expect(document.documentElement.lang).toBe('hi');
    expect(refresh).toHaveBeenCalled();
    expect(screen.queryByRole('menu')).toBeNull();
  });
  it('closes with Escape', () => {
    renderWithPrefs(<LanguageSwitch />);
    fireEvent.click(screen.getByRole('button', { name: 'Language' }));
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
  });
});

describe('ThemeToggle', () => {
  it('switches Light -> Dark -> Light and remembers it', () => {
    renderWithPrefs(<ThemeToggle />);
    fireEvent.click(screen.getByRole('button', { name: 'Dark' }));
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(document.cookie).toContain('aangan_theme=dark');
    fireEvent.click(screen.getByRole('button', { name: 'Light' }));
    expect(document.documentElement.dataset.theme).toBe('light');
  });
  it('on Auto with a dark phone, shows the Light button', () => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() });
    renderWithPrefs(<ThemeToggle />, { theme: 'auto' });
    expect(screen.getByRole('button', { name: 'Light' })).toBeTruthy();
  });
});

describe('OptionGroup', () => {
  it('marks the chosen option', () => {
    const onChange = vi.fn();
    render(
      <OptionGroup
        label="Text size"
        value="normal"
        onChange={onChange}
        options={[
          { value: 'normal', label: 'Normal' },
          { value: 'large', label: 'Large' },
        ]}
      />,
    );
    expect(screen.getByRole('button', { name: 'Normal' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Large' }));
    expect(onChange).toHaveBeenCalledWith('large');
  });
});

describe('PhoneField and EmailField (validation rule, V5-28)', () => {
  function Phone() {
    const [v, setV] = useState('');
    return <PhoneField value={v} onChange={setV} />;
  }
  function Email() {
    const [v, setV] = useState('');
    return <EmailField value={v} onChange={setV} />;
  }

  it('phone keeps only 10 digits after +91; a wrong number gets a hint after leaving the field', () => {
    renderWithPrefs(<Phone />, { locale: 'en' });
    const input = screen.getByLabelText('Mobile number') as HTMLInputElement;
    expect(input.inputMode).toBe('numeric');
    expect(input.maxLength).toBe(10);
    fireEvent.change(input, { target: { value: '98a765432101' } });
    expect(input.value).toBe('9876543210');
    fireEvent.change(input, { target: { value: '5876543210' } });
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.blur(input);
    expect(screen.getByRole('alert').textContent).toBe(MESSAGES.en.form.phoneInvalid);
    fireEvent.change(input, { target: { value: '+91 98765 43210' } });
    expect(input.value).toBe('9876543210');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('email: hint only after leaving the field, any real domain is fine', () => {
    renderWithPrefs(<Email />, { locale: 'hi' });
    const input = screen.getByRole('textbox') as HTMLInputElement;
    expect(input.maxLength).toBe(254);
    fireEvent.change(input, { target: { value: 'meena@shop' } });
    fireEvent.blur(input);
    expect(screen.getByRole('alert').textContent).toBe(MESSAGES.hi.otp.emailInvalid);
    fireEvent.change(input, { target: { value: 'meena@shop.co.in' } });
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('TextField', () => {
  it('links label, +91 and help to the input', () => {
    render(<TextField label="Phone number" prefix="+91" help="For calls and WhatsApp" />);
    const input = screen.getByLabelText('Phone number');
    const described = input.getAttribute('aria-describedby') ?? '';
    expect(described.split(' ').map((id) => document.getElementById(id)?.textContent)).toEqual([
      '+91',
      'For calls and WhatsApp',
    ]);
  });
  it('shows the mistake in simple words', () => {
    render(<TextField label="Phone number" help="For calls" error="Enter your 10-digit mobile number." />);
    expect(screen.getByLabelText('Phone number').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByRole('alert').textContent).toBe('Enter your 10-digit mobile number.');
    expect(screen.queryByText('For calls')).toBeNull();
  });
});

describe('small parts', () => {
  it('Button is type=button by default and can be disabled', () => {
    render(<Button disabled>Send OTP</Button>);
    const b = screen.getByRole('button', { name: 'Send OTP' }) as HTMLButtonElement;
    expect(b.type).toBe('button');
    expect(b.disabled).toBe(true);
  });
  it('Chip tells if it is selected', () => {
    render(<Chip selected>Plot</Chip>);
    expect(screen.getByRole('button', { name: 'Plot' }).getAttribute('aria-pressed')).toBe('true');
  });
  it('Table labels every cell (for the phone card view)', () => {
    render(<Table columns={[{ key: 'name', label: 'Name' }]} rows={[{ id: '1', cells: { name: 'Ramesh' } }]} />);
    expect(screen.getByRole('cell', { name: 'Ramesh' }).getAttribute('data-l')).toBe('Name');
  });
  it('EmptyState shows title, hint and one button', () => {
    render(<EmptyState title="Nothing found" sub="Try another type." action={<Button>Home</Button>} />);
    expect(screen.getByText('Nothing found')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Home' })).toBeTruthy();
  });
  it('SkeletonList is announced as loading', () => {
    render(<SkeletonList label="Loading" />);
    expect(screen.getByRole('status').getAttribute('aria-busy')).toBe('true');
  });
});

describe('Toast', () => {
  function Shower() {
    const toast = useToast();
    return <Button onClick={() => toast('Saved')}>Save</Button>;
  }
  it('shows a message and hides it after 2.6 seconds', () => {
    vi.useFakeTimers();
    renderWithPrefs(<Shower />);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByRole('status').textContent).toBe('Saved');
    act(() => vi.advanceTimersByTime(TOAST_MS + 10));
    expect(screen.getByRole('status').textContent).toBe('');
    vi.useRealTimers();
  });
  it('with "Undo" it stays 8 seconds; the button does it once and takes the message away (Phase 3.10)', () => {
    vi.useFakeTimers();
    const undo = vi.fn();
    function Remover() {
      const toast = useToast();
      return <Button onClick={() => toast('Deleted', undo)}>Delete</Button>;
    }
    renderWithPrefs(<Remover />);
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    act(() => vi.advanceTimersByTime(TOAST_MS + 10));
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(undo).toHaveBeenCalledOnce();
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    act(() => vi.advanceTimersByTime(8_010));
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    vi.useRealTimers();
  });
});

describe('BackToTop', () => {
  it('stands at the end of a long page only and goes back to the top', () => {
    window.scrollTo = vi.fn();
    renderWithPrefs(<BackToTop />);
    expect(screen.queryByRole('button', { name: 'Back to top' })).toBeNull();
    Object.defineProperty(document.documentElement, 'scrollHeight', { value: window.innerHeight + 500, configurable: true });
    act(() => {
      window.dispatchEvent(new Event('resize'));
    });
    fireEvent.click(screen.getByRole('button', { name: 'Back to top' }));
    expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
    Reflect.deleteProperty(document.documentElement, 'scrollHeight');
  });
});
