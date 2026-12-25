import { describe, expect, it, vi } from 'vitest';
import { goBack, parentOf } from './page-before';

describe('the arrow beside the title (owner, 25/12/2026)', () => {
  it.each([
    ['/app/members', '/app'],
    ['/app/members/1', '/app/members'],
    ['/app/settings/staff/new', '/app/settings/staff?tab=roles'],
    ['/app/settings/policy/preview', '/app/settings/policy'],
    ['/app/settings/lists/city-1', '/app/settings/lists?show=cities'],
    ['/app/listings/1/edit', '/app/listings/1'],
    ['/app/add-for/K7', '/app'],
    ['/app/switch-panel', '/app/account'],
  ])('%s belongs to %s', (path, parent) => expect(parentOf(path)).toBe(parent));

  it('the first page of a visit (or an old browser) opens the page it belongs to', () => {
    const open = vi.fn();
    goBack('/app/enquiries/7', open);
    expect(open).toHaveBeenCalledWith('/app/enquiries');
  });
});
