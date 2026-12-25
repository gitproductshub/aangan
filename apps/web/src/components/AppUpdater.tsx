'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { watchInstall } from '../lib/install';
import { compareVersion, OWN_VERSION, type AppVersion, type VersionPolicy } from '../lib/app-version';
import { KEPT } from '../lib/kept';
import { usePreferences } from './PreferencesProvider';
import { useToast } from './Toast';

const CHECK_MS = 5 * 60_000;

/** True while the person is typing: a reload now would lose what they wrote (V5-19). */
function isTyping(): boolean {
  const el = document.activeElement;
  if (!el) return false;
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || (el as HTMLElement).isContentEditable;
}

async function fetchJson<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, { cache: 'no-store' });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

/**
 * Silent auto-update + minimum version check (V5-19), in every screen, nothing to see unless a form is open.
 * - Installs the service worker (installable app, offline page, old caches removed on a new version).
 * - Compares itself with the live version when the app opens, comes back to the front, and every 5 minutes.
 * - Newer version: applied when the person is not typing; while typing a small "New update ready" shows, and the new
 *   version loads as soon as they leave the screen.
 * - Too old / switched-off version: refreshes at once.
 */
export function AppUpdater() {
  const { messages } = usePreferences();
  const toast = useToast();
  const pathname = usePathname();
  const pending = useRef(false);
  const told = useRef(false);
  const text = useRef(messages.system.updateReady);
  text.current = messages.system.updateReady;
  const showToast = useRef(toast);
  showToast.current = toast;

  // Leaving the screen = the safe moment to load the new version.
  const firstPath = useRef(pathname);
  useEffect(() => {
    if (firstPath.current !== pathname) {
      firstPath.current = pathname;
      if (pending.current) window.location.reload();
    }
  }, [pathname]);

  useEffect(() => watchInstall(), []);

  useEffect(() => {
    if (OWN_VERSION.version === 'dev') return;
    if ('serviceWorker' in navigator) void navigator.serviceWorker.register('/sw.js').catch(() => undefined);

    let active = true;
    const reload = async () => {
      // Never a reload loop: at most one automatic refresh a minute.
      const last = Number(sessionStorage.getItem('aangan_reloaded') ?? 0);
      if (Date.now() - last < 60_000) return;
      sessionStorage.setItem('aangan_reloaded', String(Date.now()));
      // A fresh start: old files are dropped, the page comes new from the server.
      try {
        const keys = await caches.keys();
        await Promise.all(keys.filter((key) => key !== KEPT).map((key) => caches.delete(key)));
      } catch {
        /* no cache support: the reload below is enough */
      }
      window.location.reload();
    };
    const check = async () => {
      if (!active || document.visibilityState === 'hidden' || !navigator.onLine) return;
      const [live, policy] = await Promise.all([
        fetchJson<AppVersion>('/app-version'),
        fetchJson<VersionPolicy>('/api/v1/app/version-policy'),
      ]);
      if (!active) return;
      const result = compareVersion(OWN_VERSION, live, policy);
      if (result === 'force') void reload();
      else if (result === 'update') {
        pending.current = true;
        if (!isTyping()) void reload();
        else if (!told.current) {
          told.current = true;
          showToast.current(text.current);
        }
      }
    };
    void check();
    const timer = window.setInterval(() => void check(), CHECK_MS);
    const back = () => void check();
    window.addEventListener('focus', back);
    document.addEventListener('visibilitychange', back);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('focus', back);
      document.removeEventListener('visibilitychange', back);
    };
  }, []);

  return null;
}
