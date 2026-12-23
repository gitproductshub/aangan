import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../../i18n/messages';
import { isFirstScreen } from '../../lib/panel-back';
import { renderWithPrefs, replace } from '../../test-utils';
import { BackGuard } from './BackGuard';

const back = () => act(() => void window.dispatchEvent(new PopStateEvent('popstate', { state: { aanganFirst: true } })));

describe('Back on the last panel screen (owner rule 23/12/2026)', () => {
  let calls: string[];
  beforeEach(() => {
    sessionStorage.clear();
    window.history.replaceState(null, '');
    replace.mockClear();
    calls = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      calls.push(String(url));
      return new Response(null, { status: 204 });
    });
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it.each(['en', 'hi', 'gu'] as const)('%s: asks; No keeps the member logged in, Yes logs out once', async (locale) => {
    const t = MESSAGES[locale].session;
    renderWithPrefs(<BackGuard />, { locale });
    expect(screen.queryByRole('alertdialog')).toBeNull();
    back();
    expect(screen.getByRole('alertdialog', { name: t.askTitle }).textContent).toContain(t.askSub);
    fireEvent.click(screen.getByRole('button', { name: t.askNo }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(calls).toEqual([]);
    back();
    fireEvent.click(screen.getByRole('button', { name: t.askYes }));
    fireEvent.click(screen.getByRole('button', { name: t.askYes }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/login'));
    expect(calls.filter((c) => c.endsWith('/auth/logout'))).toHaveLength(1);
  });

  it('Back between other screens asks nothing; coming back to the panel makes no second first screen', () => {
    const { unmount } = renderWithPrefs(<BackGuard />);
    act(() => void window.dispatchEvent(new PopStateEvent('popstate', { state: { other: true } })));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    unmount();
    const before = window.history.length;
    renderWithPrefs(<BackGuard />);
    expect(window.history.length).toBe(before);
    expect(isFirstScreen(window.history.state)).toBe(false);
  });
});
