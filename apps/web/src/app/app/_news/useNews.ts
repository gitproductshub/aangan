'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { usePreferences } from '../../../components/PreferencesProvider';
import type { Locale } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { keepPush } from '../../../lib/push';
import { askFirst } from '../../../lib/unfinished';
import { useRefresh } from '../_admin/useRefresh';

export interface NewsNumbers {
  unread: number;
  key: string;
  device: Locale | null;
}

/** The number at the bell, once for the whole panel. It also keeps this phone known to the server, and marks what somebody sees anyway as read. */
export function useNews(on: boolean): NewsNumbers | null {
  const { locale } = usePreferences();
  const path = usePathname();
  const router = useRouter();
  const [numbers, setNumbers] = useState<NewsNumbers | null>(null);
  const load = useCallback(async () => {
    if (!on) return;
    const res = await api<NewsNumbers>('/news/numbers');
    if (res.ok && res.data.key) setNumbers(res.data);
  }, [on]);
  useRefresh(load);

  const { key, device } = numbers ?? {};
  useEffect(() => {
    if (key && device !== undefined) void keepPush(key, device, locale).catch(() => undefined);
  }, [key, device, locale]);

  // The page a piece of news leads to is open: it is read.
  const some = (numbers?.unread ?? 0) > 0;
  useEffect(() => {
    if (some && path !== '/app' && !path.startsWith('/app/notifications')) void api('/news/read', { method: 'POST', body: { link: path } });
  }, [some, path]);

  // Tapped on the phone while the app is open: the page opens in here, unfinished work asks first.
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const open = (event: MessageEvent) => {
      const { type, link } = (event.data ?? {}) as { type?: string; link?: string };
      if (type === 'aangan:open' && link?.startsWith('/app')) askFirst(() => router.push(link));
    };
    navigator.serviceWorker.addEventListener('message', open);
    return () => navigator.serviceWorker.removeEventListener('message', open);
  }, [router]);
  return numbers;
}
