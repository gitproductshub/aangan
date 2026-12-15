'use client';

import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { usePreferences } from './PreferencesProvider';

// The security check (V5-24, V5-25). Which provider shows is decided by Super Admin on the server
// (GET /api/v1/captcha/config), so switching provider needs no new website version.

type Provider = 'turnstile' | 'recaptcha' | 'off';
interface WidgetApi {
  render(el: HTMLElement, options: Record<string, unknown>): string | number;
  reset(id?: string | number): void;
  remove?(id: string | number): void;
}
declare global {
  interface Window {
    turnstile?: WidgetApi;
    grecaptcha?: WidgetApi & { ready(cb: () => void): void };
  }
}

const SCRIPTS: Record<Exclude<Provider, 'off'>, (locale: string) => string> = {
  turnstile: () => 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit',
  recaptcha: (locale) => `https://www.google.com/recaptcha/api.js?render=explicit&hl=${locale}`,
};

const loading = new Map<string, Promise<void>>();
function loadScript(src: string): Promise<void> {
  const known = loading.get(src);
  if (known) return known;
  const promise = new Promise<void>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      loading.delete(src);
      reject(new Error('captcha script'));
    };
    document.head.appendChild(s);
  });
  loading.set(src, promise);
  return promise;
}

/**
 * Shows the provider's widget and reports the token: a string = solved ("" when Super Admin has switched captcha
 * off), null = not solved yet / expired. Change `resetKey` to ask for a fresh check (a token works only once).
 * `quiet`: on locked screens (login) the Turnstile box appears only when Cloudflare needs the person to tap it,
 * and no "loading" line is shown, so the locked layout stays the same.
 */
export function Captcha({
  onToken,
  resetKey = 0,
  quiet = false,
}: {
  onToken: (token: string | null) => void;
  resetKey?: number;
  quiet?: boolean;
}) {
  const { locale, shownTheme, messages } = usePreferences();
  const box = useRef<HTMLDivElement>(null);
  const report = useRef(onToken);
  report.current = onToken;
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    let cancelled = false;
    let widget: { api: WidgetApi; id: string | number } | null = null;
    report.current(null);

    (async () => {
      const config = await api<{ provider: Provider; siteKey: string | null }>('/captcha/config');
      if (cancelled) return;
      if (!config.ok) return setState('error');
      const { provider, siteKey } = config.data;
      if (provider === 'off' || !siteKey) {
        setState('ready');
        return report.current('');
      }
      await loadScript(SCRIPTS[provider](locale));
      const options = {
        sitekey: siteKey,
        theme: shownTheme,
        callback: (token: string) => report.current(token),
        'expired-callback': () => report.current(null),
        'error-callback': () => report.current(null),
      };
      const render = (widgetApi: WidgetApi | undefined, extra: Record<string, unknown>) => {
        if (cancelled || !widgetApi || !box.current) return;
        widget = { api: widgetApi, id: widgetApi.render(box.current, { ...options, ...extra }) };
        setState('ready');
      };
      if (provider === 'turnstile') render(window.turnstile, { size: 'flexible', language: 'auto', ...(quiet ? { appearance: 'interaction-only' } : {}) });
      else window.grecaptcha?.ready(() => render(window.grecaptcha, {}));
    })().catch(() => !cancelled && setState('error'));

    return () => {
      cancelled = true;
      if (widget) {
        const { api: widgetApi, id } = widget;
        if (widgetApi.remove) widgetApi.remove(id);
        else widgetApi.reset(id);
      }
      if (box.current) box.current.innerHTML = '';
    };
  }, [locale, shownTheme, resetKey, quiet]);

  return (
    <div>
      <div ref={box} />
      {state === 'loading' && !quiet ? (
        <p role="status" style={{ margin: 0, fontSize: 'var(--text-12-5)', color: 'var(--muted)' }}>
          {messages.otp.captchaLoading}
        </p>
      ) : null}
      {state === 'error' ? (
        <p role="alert" style={{ margin: 0, fontSize: 'var(--text-12-5)', fontWeight: 700, color: 'var(--errorInk)' }}>
          {messages.otp.captchaError}
        </p>
      ) : null}
    </div>
  );
}
