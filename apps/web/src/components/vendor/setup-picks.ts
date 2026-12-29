import { SETUP_KINDS, type SetupKind } from '@aangan/validation';
import { useMemo, useSyncExternalStore } from 'react';
import type { Names } from '../../app/app/_property/property-types';
import type { ShopCard } from './shop-look';

/** Answer of GET /site/home-setup (apps/api/src/site/site-vendors.service.ts). */
export interface HomeSetupData {
  city: (Names & { id: string }) | null;
  steps: { kind: SetupKind; shops: ShopCard[] }[];
}
type Picks = Partial<Record<SetupKind, string>>;

const KEY = 'aangan:setup';
const listeners = new Set<() => void>();
const listen = (on: () => void) => {
  listeners.add(on);
  return () => void listeners.delete(on);
};
const kept = (): string => window.sessionStorage.getItem(KEY) ?? '';
function read(text: string): { city: string; picks: Picks } {
  try {
    const all = JSON.parse(text) as { city?: unknown; picks?: Record<string, unknown> };
    return { city: String(all.city ?? ''), picks: Object.fromEntries(SETUP_KINDS.flatMap((kind) => (typeof all.picks?.[kind] === 'string' ? [[kind, all.picks[kind]]] : []))) };
  } catch {
    return { city: '', picks: {} };
  }
}
const write = (value: { city: string; picks: Picks } | null) => {
  if (value) window.sessionStorage.setItem(KEY, JSON.stringify(value));
  else window.sessionStorage.removeItem(KEY);
  for (const on of listeners) on();
};
/** The city he was choosing in; '' = none. */
export const setupCity = (): string => read(kept()).city;
export const forgetSetup = (): void => write(null);

/** The shops he chose, in this tab only: they are still there after the login, a reload and a look at a shop. */
export function useSetupPicks(city: string): { picks: Picks; pick: (kind: SetupKind, shopId: string | null) => void } {
  const text = useSyncExternalStore(listen, kept, () => '');
  const picks = useMemo(() => {
    const all = read(text);
    return all.city === city ? all.picks : {};
  }, [text, city]);
  const pick = (kind: SetupKind, shopId: string | null) => {
    write({ city, picks: { ...picks, [kind]: shopId ?? undefined } });
  };
  return { picks, pick };
}
