import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithPrefs } from '../../../test-utils';
import { type Member, MemberProvider } from '../member-context';
import { SwitchPanelScreen } from './SwitchPanelScreen';

const admin: Member = { id: 'admin-1', fullName: 'Admin', email: 'a@example.com', role: 'SUPER_ADMIN', status: 'ACTIVE', sessionKind: 'admin', demo: null, rowsPerPage: 20 };
let on = true;
let sent: { path: string; body: unknown }[];
const show = async () => {
  renderWithPrefs(
    <MemberProvider value={admin}>
      <SwitchPanelScreen />
    </MemberProvider>,
  );
  await act(async () => {});
};
const tap = async (name: string | RegExp, role = 'button') => {
  fireEvent.click(screen.getByRole(role, { name }));
  await act(async () => {});
};

describe('Switch panel (Phase 2.9)', () => {
  beforeEach(() => {
    on = true;
    sent = [];
    window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      const path = String(url).replace('/api/v1/admin', '');
      if (init?.method === 'POST') {
        const body = init.body ? JSON.parse(String(init.body)) : null;
        sent.push({ path, body });
        if (path.endsWith('/open')) return new Response(JSON.stringify({ refused: true, statusCode: 403, code: 'TWO_FACTOR_REQUIRED' }));
        if (path.endsWith('/switch')) on = body.on;
        return new Response(null, { status: 204 });
      }
      return new Response(JSON.stringify(path === '/test-panel' ? { on, defaults: { on: true } } : { items: [], total: 0 }));
    });
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('six panels; what is not built yet says so; opening asks first, then for the authenticator code', async () => {
    await show();
    expect(screen.getAllByText('Coming soon')).toHaveLength(5);
    expect(screen.getByText('No test property')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Empty' })).toBeNull();
    expect(screen.getByText('These are the default settings.')).toBeTruthy();
    await tap(/^Broker/);
    expect(sent).toEqual([]);
    await tap('Open panel');
    expect(sent).toEqual([{ path: '/test-panel/open', body: { role: 'BROKER' } }]);
    expect(screen.getByLabelText('6-digit code')).toBeTruthy();
  });

  it('off: no panel can be opened; "Reset to default" turns it on again', async () => {
    await show();
    await tap(/Use Switch panel/, 'switch');
    await tap('Turn off');
    expect(sent.at(-1)).toEqual({ path: '/test-panel/switch', body: { on: false } });
    expect(screen.getByRole('button', { name: /^Customer/ })).toHaveProperty('disabled', true);
    await tap('Reset to default');
    fireEvent.click(screen.getAllByRole('button', { name: 'Reset to default' }).at(-1)!);
    await act(async () => {});
    expect(sent.at(-1)).toEqual({ path: '/test-panel/switch', body: { on: true } });
    expect(screen.getByRole('button', { name: /^Customer/ })).toHaveProperty('disabled', false);
  });
});
