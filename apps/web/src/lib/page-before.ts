import { pageBefore } from './back-guard';
import { askFirst } from './unfinished';

/** Pages whose address does not say where they belong. */
const PARENTS: Record<string, string> = { '/app/switch-panel': '/app/account' };

/** "/app/settings/plans/broker/premium": the tab of that role and plan. */
function planTab(path: string): string {
  const [role = '', tier = ''] = path.split('/').slice(4);
  return `/app/settings/plans?of=${role}&plan=${tier}`;
}

/** Where this page belongs: "/app/members/1" to "/app/members". */
export function parentOf(path: string): string {
  if (path.startsWith('/app/add-for/')) return '/app';
  if (path.startsWith('/app/settings/lists/')) return '/app/settings/lists?show=cities';
  if (path.startsWith('/app/settings/plans/')) return planTab(path);
  if (path.startsWith('/app/settings/staff/')) return '/app/settings/staff?tab=roles';
  if (path.startsWith('/app/locker/')) return `/app/find/projects/${path.split('/')[3] ?? ''}`;
  if (path.startsWith('/app/invest/')) return `/app/find/projects/${path.split('/')[3] ?? ''}`;
  if (path.startsWith('/app/partner/')) return '/app/partners';
  if (/^\/app\/enquiries\/(partner|land)\//.test(path)) return '/app/enquiries';
  if (path === '/app/partners') return '/app/enquiries';
  if (path.startsWith('/app/find/projects/')) return '/app/find';
  if (path.startsWith('/app/find/vendors/')) return '/app/enquiries?side=out';
  if (path.startsWith('/app/network/projects/')) return '/app/network';
  return PARENTS[path] ?? (path.split('/').slice(0, -1).join('/') || '/app');
}

/**
 * The arrow beside the title (owner, 25/12/2026): to the page before, like Back of the phone; work that is not saved asks first. The first
 * page of this visit (opened from a link) has none before it: then to the page it belongs to.
 */
export function goBack(path: string, open: (path: string) => void): void {
  askFirst(() => (pageBefore() ? window.history.back() : open(parentOf(path))));
}
