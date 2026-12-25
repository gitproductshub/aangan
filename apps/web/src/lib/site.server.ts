import { cookies, headers } from 'next/headers';
import { cache } from 'react';
import type { Contact, SiteFound, SiteHome, SiteProperty } from '../app/(site)/_site/site-types';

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
async function load<T>(path: string, init: RequestInit): Promise<T | 'gone' | null> {
  const origin = (process.env.API_ORIGIN ?? 'http://localhost:4000').replace(/\/+$/, '');
  try {
    const res = await fetch(`${origin}/api/v1${path}`, { ...init, signal: AbortSignal.timeout(WAIT_MS) });
    return res.ok ? ((await res.json()) as T) : res.status === 404 || res.status === 400 ? 'gone' : null;
  } catch {
    return null;
  }
}

export const readHome = () => ask<SiteHome>('/site/home');
export const readFound = (path: string) => ask<SiteFound>(path);
/** One property; asked once for the page and for its name in the tab. 'gone' = it is not open (any more). */
export const readProperty = cache(async (id: string) => load<SiteProperty>(`/site/properties/${encodeURIComponent(id)}`, await asVisitor()));
/** Aangan's own numbers; the same for everybody, so five minutes old is good enough. */
export async function readContact(): Promise<Contact | null> {
  const contact = await load<Contact>('/support/contact', { next: { revalidate: 300 } } as RequestInit);
  return contact === 'gone' ? null : contact;
}
