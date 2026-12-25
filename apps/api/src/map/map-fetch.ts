import type { KeyCheck } from '../common/key-check.js';
import { MapError } from './map.types.js';

const WAIT_MS = 6_000;

/** One request to a map company. Its errors name the company and the status, never the address: a key can stand in it. */
export async function askMap(who: string, url: string | URL, init: RequestInit = {}): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(WAIT_MS) });
  } catch {
    throw new MapError('down', `${who} did not answer`);
  }
  if (res.ok) return res;
  await res.body?.cancel().catch(() => undefined);
  const problem = res.status === 429 ? 'limit' : res.status === 401 || res.status === 403 ? 'keys' : 'down';
  throw new MapError(problem, `${who} answered ${res.status}`);
}

export async function askJson(who: string, url: string | URL, init?: RequestInit): Promise<unknown> {
  const res = await askMap(who, url, init);
  return res.json().catch(() => {
    throw new MapError('down', `${who} sent an unknown answer`);
  });
}

export async function checkMap(work: () => Promise<unknown>): Promise<KeyCheck> {
  try {
    await work();
    return 'ok';
  } catch (error) {
    return error instanceof MapError && error.problem === 'keys' ? 'wrong-keys' : 'unreachable';
  }
}

/** A place on the earth, or null: an answer from outside is never trusted. */
export function pointOf(lat: unknown, lng: unknown): { lat: number; lng: number } | null {
  const [a, b] = [Number(lat), Number(lng)];
  if (lat === null || lng === null || lat === '' || lng === '' || !Number.isFinite(a) || !Number.isFinite(b) || Math.abs(a) > 90 || Math.abs(b) > 180) return null;
  return { lat: Math.round(a * 1e6) / 1e6, lng: Math.round(b * 1e6) / 1e6 };
}

export const words = (value: unknown, most: number): string => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, most) : '');
