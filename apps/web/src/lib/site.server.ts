import type { SiteFeatureKey } from '@aangan/validation';
import type { Metadata } from 'next';
import { cookies, headers } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { cache } from 'react';
import type { Messages } from '../i18n/messages';
import type { OffList } from './features';
import { getPreferences } from './preferences.server';
import { readTexts, siteLook } from './texts.server';
import type { HomeSetupData } from '../components/vendor/setup-picks';
import type { SupportContact } from './support-hours';
import type { EventFull, SiteBrokerPage, SiteBrokers, SiteBuilderPage, SiteBuilders, SiteEvents, SiteFound, SiteHome, SiteProject, SiteProperty, SiteTowns, SiteVendorPage, SiteVendors } from '../app/(site)/_site/site-types';

/** The page never waits longer for the API; the browser asks again then. */
const WAIT_MS = 3000;
// The API's cookies ("__Host-" outside development); httpOnly, so only the server can see that they are there.
const SESSION = ['__Host-aangan_sid', 'aangan_sid'];
const TEST = ['__Host-aangan_test', 'aangan_test'];

/** Somebody is logged in here, as far as the cookie says; the panel itself asks the API. */
export async function loggedIn(): Promise<boolean> {
  const jar = await cookies();
  return SESSION.some((name) => jar.has(name));
}

/**
 * Asks the API for a page of the website. The API learns who is there only where a test account of "Switch panel" is open (it then answers
 * with test properties, for this browser alone); everybody else is the same visitor. null = the API is slow or asleep.
 */
async function ask<T>(path: string): Promise<T | null> {
  const answer = await load<T>(path, await asVisitor());
  return answer === 'gone' ? null : answer;
}
async function asVisitor(): Promise<RequestInit> {
  const jar = await cookies();
  const own = TEST.some((name) => jar.has(name)) ? [...SESSION, ...TEST].flatMap((name) => (jar.has(name) ? [`${name}=${jar.get(name)?.value}`] : [])) : [];
  const from = (await headers()).get('x-forwarded-for');
  return { cache: 'no-store', headers: { ...(own.length ? { Cookie: own.join('; ') } : {}), ...(from ? { 'X-Forwarded-For': from } : {}) } };
}
const CLOSED: Record<string, string> = { IP_BLOCKED: '/stopped', MAINTENANCE: '/stopped?why=care' };
async function load<T>(path: string, init: RequestInit): Promise<T | 'gone' | null> {
  let closed: string | undefined;
  const origin = (process.env.API_ORIGIN ?? 'http://localhost:4000').replace(/\/+$/, '');
  try {
    const res = await fetch(`${origin}/api/v1${path}`, { ...init, signal: AbortSignal.timeout(WAIT_MS) });
    if (res.ok) return (await res.json()) as T;
    // Only a connection that Super Admin blocked (Phase 10.4) and "closed for a while" (Phase 10.6) are refused here.
    closed = res.status === 403 ? CLOSED[((await res.json()) as { code?: string }).code ?? ''] : undefined;
    if (!closed) return res.status === 404 || res.status === 400 ? 'gone' : null;
  } catch {
    return null;
  }
  redirect(closed);
}

export const readHome = () => ask<SiteHome>('/site/home');
export const readFound = (path: string) => ask<SiteFound>(path);
/** One property; asked once for the page and for its name in the tab. 'gone' = it is not open (any more). */
export const readProperty = cache(async (id: string) => load<SiteProperty>(`/site/properties/${encodeURIComponent(id)}`, await asVisitor()));
export const readPeople = (path: string) => ask<SiteBrokers | SiteBuilders | SiteVendors>(path);
export const readBroker = cache(async (id: string) => load<SiteBrokerPage>(`/site/brokers/${encodeURIComponent(id)}`, await asVisitor()));
export const readBuilder = cache(async (id: string) => load<SiteBuilderPage>(`/site/builders/${encodeURIComponent(id)}`, await asVisitor()));
export const readVendor = cache(async (id: string) => load<SiteVendorPage>(`/site/vendors/${encodeURIComponent(id)}`, await asVisitor()));
/** The Home Setup Package (Phase 8.6). */
export const readSetup = (city?: string) => ask<HomeSetupData>(`/site/home-setup${city ? `?city=${city}` : ''}`);
/** Township and plotting: the projects of developers (Phase 7.4). */
export const readTowns = (path: string) => ask<SiteTowns>(path);
export const readProject = cache(async (id: string) => load<SiteProject>(`/site/projects/${encodeURIComponent(id)}`, await asVisitor()));
/** Offers, expos and seminars (Phase 10.13). */
export const readEvents = (path: string) => ask<SiteEvents>(path);
export const readEvent = cache(async (id: string) => load<EventFull>(`/site/events/${encodeURIComponent(id)}`, await asVisitor()));
/** Aangan's own numbers; the same for everybody, so five minutes old is good enough. */
export async function readContact(): Promise<SupportContact | null> {
  const contact = await load<SupportContact>('/support/contact', { next: { revalidate: 300 } } as RequestInit);
  return contact === 'gone' ? null : contact;
}

/** The pages Super Admin switched off (Phase 10.5); asked for every page, so a switch counts at once. The API down = nothing is off. */
export const readOff = cache(async (): Promise<OffList> => {
  const off = await load<OffList>('/site/off', await asVisitor());
  return off && off !== 'gone' ? off : {};
});
/** Before anything of such a page: hidden = not found; true = "Coming soon" stands there. */
export async function isClosed(page: SiteFeatureKey): Promise<boolean> {
  const look = (await readOff())[page];
  if (look === 'HIDDEN') notFound();
  return look !== undefined;
}

interface OpenPage {
  id: string;
  at: string;
  of: 'property' | 'projects' | 'events';
}
/** The open properties, projects and events for the sitemap; five minutes old is good enough. */
export async function readPages(): Promise<OpenPage[]> {
  const pages = await load<OpenPage[]>('/site/pages', { next: { revalidate: 300 } } as RequestInit);
  return Array.isArray(pages) ? pages : [];
}

/** Google may list the website: only on the live hosting, from the launch on. */
export const listed = (): boolean => process.env.SITE_INDEX === 'on';
/** The address this website is open under now. */
export async function siteOrigin(): Promise<string> {
  const asked = await headers();
  return `${asked.get('x-forwarded-proto')?.split(',')[0] ?? 'https'}://${asked.get('x-forwarded-host') ?? asked.get('host')}`;
}
/** Name and line of a page in the tab, in Google and where its link is sent around. */
export async function pageMeta(page: keyof Messages['site']['google'], path: string): Promise<Metadata> {
  const { siteName, picture } = await siteLook();
  const [title = '', description = ''] = (await readTexts((await getPreferences()).locale)).site.google[page];
  return { metadataBase: new URL(await siteOrigin()), title, description, alternates: { canonical: path }, openGraph: { type: 'website', siteName, url: path, title, description, images: [picture] } };
}
