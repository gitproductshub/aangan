import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../../i18n/messages';
import { renderWithPrefs, replace } from '../../test-utils';
import { MemberHome } from './MemberHome';

describe('MemberHome (after login)', () => {
  beforeEach(() => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
    replace.mockClear();
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('shows the member and how long the login lasts; Log out ends it and goes to login', async () => {
    const urls: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      urls.push(String(url));
      if (String(url).endsWith('/auth/me')) {
        return new Response(JSON.stringify({ id: '1', fullName: 'Ramesh Patel', sessionKind: 'browser' }));
      }
      return new Response(null, { status: 204 });
    });
    renderWithPrefs(<MemberHome />, { locale: 'hi' });
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe('नमस्ते, Ramesh Patel');
    screen.getByText(MESSAGES.hi.session.browser);
    fireEvent.click(screen.getByRole('button', { name: 'लॉग आउट' }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/login'));
    expect(urls).toEqual(['/api/v1/auth/me', '/api/v1/auth/logout']);
  });

  it('not logged in -> login screen', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ code: 'NOT_LOGGED_IN' }), { status: 401 }));
    renderWithPrefs(<MemberHome />);
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/login'));
  });
});
