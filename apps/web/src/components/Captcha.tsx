'use client';

import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { Button } from './Button';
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
 * The box is always visible (owner rule 15 Dec). An expired token resets the box by itself; when the check fails or
 * does not load, a "Check again" button starts a new check (V5-28 small fix).
 */
export function Captcha({ onToken, resetKey = 0 }: { onToken: (token: string | null) => void; resetKey?: number }) {
  const { locale, shownTheme, messages } = usePreferences();
  const box = useRef<HTMLDivElement>(null);
  const report = useRef(onToken);
  report.current = onToken;
  const [state, setState] = useState<'loading' | 'ready' | 'failed' | 'error'>('loading');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let widget: { api: WidgetApi; id: string | number } | null = null;
    report.current(null);
    setState('loading');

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
        callback: (token: string) => {
          setState('ready');
          report.current(token);
        },
        // Token too old: start a fresh check in the same box.
        'expired-callback': () => {
          report.current(null);
          if (widget) widget.api.reset(widget.id);
        },
        'error-callback': () => {
          report.current(null);
          setState('failed');
        },
      };
      const render = (widgetApi: WidgetApi | undefined, extra: Record<string, unknown>) => {
        if (cancelled || !widgetApi || !box.current) return;
        widget = { api: widgetApi, id: widgetApi.render(box.current, { ...options, ...extra }) };
        setState('ready');
      };
      // Turnstile's "flexible" box is at least 300px wide: on a narrow phone (360px screen) use its "compact" box.
      const size = (box.current?.clientWidth ?? 300) < 300 ? 'compact' : 'flexible';
      if (provider === 'turnstile') render(window.turnstile, { size, language: 'auto', 'refresh-expired': 'auto' });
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
  }, [locale, shownTheme, resetKey, retry]);

  const line = { margin: 0, fontSize: 'var(--text-12-5)' } as const;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-6)' }}>
      <div ref={box} />
      {state === 'loading' ? (
        <p role="status" style={{ ...line, color: 'var(--muted)' }}>
          {messages.otp.captchaLoading}
        </p>
      ) : null}
      {state === 'error' ? (
        <p role="alert" style={{ ...line, fontWeight: 700, color: 'var(--errorInk)' }}>
          {messages.otp.captchaError}
        </p>
      ) : null}
      {state === 'failed' || state === 'error' ? (
        <Button variant="outline" size="sm" onClick={() => setRetry((n) => n + 1)}>
          {messages.otp.captchaRetry}
        </Button>
      ) : null}
    </div>
  );
}
