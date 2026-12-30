import { type Locale } from '../i18n/config';
import { api } from './api';

/**
 * News on the phone, also when the app is closed (Web Push, V4-11; Phase 10.1). The browser gives an address of its own; only the server uses it.
 * CANNOT = this browser has no push (an iPhone only has it in the installed app); BLOCKED = the member said no in the browser, only there he can undo it.
 */
export type PushState = 'CANNOT' | 'BLOCKED' | 'OFF' | 'ON';

export const isPhone = () => /Android|iPhone|iPad|Mobile/.test(navigator.userAgent);
const can = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

const worker = async () => (can() ? await navigator.serviceWorker.getRegistration('/') : undefined);
const address = async () => (await worker())?.pushManager.getSubscription();

/** Not asked yet: only then the question of the browser can come. */
export const neverAsked = () => can() && Notification.permission === 'default';

export async function pushState(): Promise<PushState> {
  if (!can()) return 'CANNOT';
  if (Notification.permission === 'denied') return 'BLOCKED';
  return Notification.permission === 'granted' && (await address()) ? 'ON' : 'OFF';
}

const bytes = (key: string) => Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const text = (key: ArrayBuffer | null) => btoa(String.fromCharCode(...new Uint8Array(key ?? new ArrayBuffer(0)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function tellServer(from: PushSubscription, locale: Locale): Promise<boolean> {
  const res = await api('/news/device', { method: 'POST', body: { endpoint: from.endpoint, p256dh: text(from.getKey('p256dh')), auth: text(from.getKey('auth')), locale } });
  return res.ok;
}

/** An address made for another key of ours is of no use any more: a new one. */
async function addressFor(key: string, registration: ServiceWorkerRegistration): Promise<PushSubscription> {
  const old = await registration.pushManager.getSubscription();
  if (old && text(old.options.applicationServerKey) === key) return old;
  await old?.unsubscribe();
  return registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) });
}

/** Asks the browser (it asks the member), then tells the server. Call it from a tap: browsers want that. */
export async function pushOn(key: string, locale: Locale): Promise<'ON' | 'BLOCKED' | 'NO' | 'FAILED'> {
  if ((await Notification.requestPermission()) !== 'granted') return Notification.permission === 'denied' ? 'BLOCKED' : 'NO';
  try {
    const registration = await worker();
    return registration && (await tellServer(await addressFor(key, registration), locale)) ? 'ON' : 'FAILED';
  } catch {
    return 'FAILED';
  }
}

export async function pushOff(): Promise<boolean> {
  const res = await api('/news/device/off', { method: 'POST' });
  if (res.ok) await (await address())?.unsubscribe().catch(() => false);
  return res.ok;
}

/** On here, but the server does not know it for this login (a new login, another language, a new key): told quietly. */
export async function keepPush(key: string, known: Locale | null, locale: Locale): Promise<void> {
  if (!can() || Notification.permission !== 'granted') return;
  const now = await address();
  if (!now || (known === locale && text(now.options.applicationServerKey) === key)) return;
  const registration = await worker();
  if (registration) await tellServer(await addressFor(key, registration), locale);
}
