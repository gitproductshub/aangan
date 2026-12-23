import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PolicyBack } from './PolicyBack';

const answer = (member: object | null) =>
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify({ member })));
const show = (session: boolean) => render(<PolicyBack session={session} site="Back to website" dashboard="Back to dashboard" />);
const link = (name: string) => screen.getByRole('link', { name }).getAttribute('href');

describe('link under Terms / Privacy (owner, 23/12/2026)', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('visitor: website, the server is not asked', () => {
    const fetch = answer(null);
    show(false);
    expect(link('Back to website')).toBe('/');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('logged in: own dashboard', async () => {
    const fetch = answer({ id: '1' });
    show(true);
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(link('Back to dashboard')).toBe('/app');
  });

  it('the login has ended: website', async () => {
    answer(null);
    show(true);
    await waitFor(() => expect(link('Back to website')).toBe('/'));
  });
});
