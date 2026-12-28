import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithPrefs } from '../../../test-utils';
import type { Banner } from './BannerDialog';
import { BannersScreen } from './BannersScreen';

vi.mock('../../../lib/upload', () => ({ upload: vi.fn(async (path: string) => (sent.push({ path, body: 'photo' }), { ok: true, data: null })) }));
vi.mock('../../../lib/shrink', () => ({ smallPhoto: async (file: Blob) => file }));
const one = (id: string, more: Partial<Banner> = {}): Banner => ({ id, kind: 'BUILDER', title: `Ad ${id}`, line: null, by: null, place: null, price: null, link: '/projects', photo: '/x', shown: true, ...more });
let items: Banner[];
let sent: { path: string; body: unknown }[] = [];
let gone: string[];
const show = async () => {
  renderWithPrefs(<BannersScreen />);
  await act(async () => {});
};
const tap = async (name: string | RegExp) => {
  fireEvent.click(screen.getByRole('button', { name }));
  await act(async () => {});
};
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('Super Admin > Banner (Phase 7.11)', () => {
  beforeEach(() => {
    items = [one('a'), one('b', { shown: false }), one('c', { photo: null, shown: false })];
    sent = [];
    gone = [];
    // The table of a computer.
    window.matchMedia = vi.fn().mockReturnValue({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() });
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      if (init?.method === 'HEAD') return new Response(null, { status: gone.includes(String(url)) ? 404 : 200 });
      const path = String(url).replace('/api/v1', '');
      if (init?.method !== 'POST') return new Response(JSON.stringify({ items }));
      sent.push({ path, body: init.body ? JSON.parse(String(init.body)) : null });
      return path === '/admin/banners' ? new Response(JSON.stringify({ id: 'new' }), { status: 201 }) : new Response(null, { status: 204 });
    });
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('every ad with its state; on and off, and the order, with one tap', async () => {
    await show();
    const rows = screen.getAllByRole('row').slice(1);
    expect(rows.map((r) => within(r).getByText(/^(On|Off|Photo missing)$/).textContent)).toEqual(['On', 'Off', 'Photo missing']);
    expect(screen.queryByRole('button', { name: 'Turn on: Ad c' })).toBeNull();
    await tap('Turn off: Ad a');
    await tap('Turn on: Ad b');
    await tap('Move down: Ad a');
    expect(sent).toEqual([
      { path: '/admin/banners/a/off', body: null },
      { path: '/admin/banners/b/on', body: null },
      { path: '/admin/banners/order', body: { ids: ['b', 'a', 'c'] } },
    ]);
    expect((screen.getByRole('button', { name: 'Move up: Ad a' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('a new one: only with photo, title and a link that is there; it goes up with its photo and is put on', async () => {
    await show();
    await tap('Add banner');
    const save = () => screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement;
    type('Title', 'New flats');
    type('Link of the button', 'javascript:alert(1)');
    fireEvent.blur(screen.getByLabelText('Link of the button'));
    expect(screen.getByText('Start with / or https://')).toBeTruthy();
    type('Link of the button', `${window.location.origin}/projects/9`);
    expect((screen.getByLabelText('Link of the button') as HTMLInputElement).value).toBe('/projects/9');
    expect(save().disabled).toBe(true);
    fireEvent.change(document.querySelector('input[type=file]') as Element, { target: { files: [new File(['x'], 'x.jpg')] } });
    expect(save().disabled).toBe(false);
    gone = ['/projects/9'];
    await tap('Save');
    expect([sent, screen.getByText('This page is not on the website.').textContent]).toEqual([[], 'This page is not on the website.']);
    gone = [];
    await tap('Save');
    expect(sent).toEqual([
      { path: '/admin/banners', body: { kind: 'BUILDER', title: 'New flats', line: null, by: null, place: null, price: null, link: '/projects/9' } },
      { path: '/admin/banners/new/photo', body: 'photo' },
      { path: '/admin/banners/new/on', body: null },
    ]);
  });

  it('removing asks first and can be undone; at 8 there is no room for another', async () => {
    await show();
    await tap('Remove: Ad a');
    await tap('Remove');
    await tap('Undo');
    expect(sent.map((s) => s.path)).toEqual(['/admin/banners/a/remove', '/admin/banners/a/restore']);
    cleanup();
    items = Array.from({ length: 8 }, (_, i) => one(String(i)));
    await show();
    expect([screen.queryByRole('button', { name: 'Add banner' }), screen.getByText('All 8 places are taken').tagName]).toEqual([null, 'P']);
  });
});
