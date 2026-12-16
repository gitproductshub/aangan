'use client';

import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { Button } from './Button';
import { OneLine } from './OneLine';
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
 *
 * Language / theme switch (V5-28 small fix, 16 Dec): a provider's box cannot change its look after it is drawn. Before
 * the check is solved the box is drawn again in the new look (nothing is lost). Once solved, the box and its token are
 * kept (Cloudflare: a token stays valid for 5 minutes, used once), so the member never ticks twice; the box takes the
 * new look at its next fresh check (after the token is used or expires).
 */
export function Captcha({ onToken, resetKey = 0 }: { onToken: (token: string | null) => void; resetKey?: number }) {
  const { locale, shownTheme, messages } = usePreferences();
  const box = useRef<HTMLDivElement>(null);
  const report = useRef(onToken);
  report.current = onToken;
  const [state, setState] = useState<'loading' | 'ready' | 'failed' | 'error'>('loading');
  const [retry, setRetry] = useState(0);
  // Look of the next box drawn; read when drawing, so a language / theme switch alone never throws away a solved check.
  const look = useRef({ locale, shownTheme });
  look.current = { locale, shownTheme };
  const solved = useRef(false);
  const staleLook = useRef(false);
  const [redraw, setRedraw] = useState(0);
  const firstLook = useRef(true);

  useEffect(() => {
    if (firstLook.current) {
      firstLook.current = false;
      return;
    }
    if (solved.current) staleLook.current = true;
    else setRedraw((n) => n + 1);
  }, [locale, shownTheme]);

  useEffect(() => {
    let cancelled = false;
    let widget: { api: WidgetApi; id: string | number } | null = null;
    const { locale: lang, shownTheme: theme } = look.current;
    solved.current = false;
    staleLook.current = false;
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
      await loadScript(SCRIPTS[provider](lang));
      const options = {
        sitekey: siteKey,
        theme,
        callback: (token: string) => {
          solved.current = true;
          setState('ready');
          report.current(token);
        },
        // Token too old: start a fresh check (in the new look if the language / theme changed meanwhile).
        'expired-callback': () => {
          solved.current = false;
          report.current(null);
          if (staleLook.current) setRedraw((n) => n + 1);
          else if (widget) widget.api.reset(widget.id);
        },
        'error-callback': () => {
          solved.current = false;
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
  }, [resetKey, retry, redraw]);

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
        <OneLine style={{ ...line, fontWeight: 700, color: 'var(--errorInk)' }}>{messages.otp.captchaError}</OneLine>
      ) : null}
      {state === 'failed' || state === 'error' ? (
        <Button variant="outline" size="sm" onClick={() => setRetry((n) => n + 1)}>
          {messages.otp.captchaRetry}
        </Button>
      ) : null}
    </div>
  );
}
