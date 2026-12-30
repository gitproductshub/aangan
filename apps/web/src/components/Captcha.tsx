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

/** Narrowest box each provider can draw: Turnstile "flexible" is at least 300px, Google's box 304px. */
const MIN_WIDTH: Record<Exclude<Provider, 'off'>, number> = { turnstile: 300, recaptcha: 304 };

/** A token is used within this time (Cloudflare: valid 5 minutes); after it the check starts again. */
const TOKEN_MS = 4.5 * 60_000;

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
 *
 * `using`: Super Admin tries a provider before he chooses it (Phase 10.3); without it the one in force. Read when drawing.
 */
export function Captcha({ onToken, resetKey = 0, using }: { onToken: (token: string | null) => void; resetKey?: number; using?: { provider: Provider; siteKey: string | null } }) {
  const { locale, shownTheme, messages } = usePreferences();
  const outer = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  // Full card width on every screen (owner, 17 Dec): the box is always Turnstile's "flexible" one. Where the card is
  // narrower than the provider's smallest box (phones of 320-360px), the whole box is drawn at that size and scaled
  // down to the card's width, never the half-width "compact" box.
  const [minWidth, setMinWidth] = useState(0);
  const [fit, setFit] = useState({ scale: 1, height: 0 });
  useEffect(() => {
    const o = outer.current;
    const inner = box.current;
    if (!o || !inner || typeof ResizeObserver === 'undefined') return;
    const update = () => {
      const scale = minWidth > 0 ? Math.min(1, o.clientWidth / minWidth) : 1;
      setFit({ scale, height: Math.ceil(inner.offsetHeight * scale) });
    };
    const watch = new ResizeObserver(update);
    watch.observe(o);
    watch.observe(inner);
    update();
    return () => watch.disconnect();
  }, [minWidth]);
  const report = useRef(onToken);
  report.current = onToken;
  const [state, setState] = useState<'loading' | 'ready' | 'failed' | 'error'>('loading');
  const [retry, setRetry] = useState(0);
  // Look of the next box drawn; read when drawing, so a language / theme switch alone never throws away a solved check.
  const look = useRef({ locale, shownTheme });
  look.current = { locale, shownTheme };
  const trial = useRef(using);
  const solved = useRef(false);
  // When the token was given: a token is good for 5 minutes. Timers sleep in a background tab, so the age is checked
  // again when the person comes back (owner, 17 Dec: the buttons must not stay on with a dead token).
  const solvedAt = useRef(0);
  const widgetRef = useRef<{ api: WidgetApi; id: string | number } | null>(null);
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
    const expire = () => {
      const w = widgetRef.current;
      if (!solved.current || !w || Date.now() - solvedAt.current < TOKEN_MS) return;
      solved.current = false;
      report.current(null);
      w.api.reset(w.id);
    };
    const timer = window.setInterval(expire, 10_000);
    document.addEventListener('visibilitychange', expire);
    window.addEventListener('focus', expire);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', expire);
      window.removeEventListener('focus', expire);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    let widget: { api: WidgetApi; id: string | number } | null = null;
    const { locale: lang, shownTheme: theme } = look.current;
    solved.current = false;
    staleLook.current = false;
    report.current(null);
    setState('loading');

    (async () => {
      const config = trial.current ? { ok: true as const, data: trial.current } : await api<{ provider: Provider; siteKey: string | null }>('/captcha/config');
      if (cancelled) return;
      if (!config.ok) return setState('error');
      const { provider, siteKey } = config.data;
      if (provider === 'off' || !siteKey) {
        setState('ready');
        return report.current('');
      }
      setMinWidth(MIN_WIDTH[provider]);
      await loadScript(SCRIPTS[provider](lang));
      const options = {
        sitekey: siteKey,
        theme,
        callback: (token: string) => {
          solved.current = true;
          solvedAt.current = Date.now();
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
        widgetRef.current = widget;
        setState('ready');
      };
      if (provider === 'turnstile') render(window.turnstile, { size: 'flexible', language: 'auto', 'refresh-expired': 'auto' });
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
      <div ref={outer} style={fit.scale < 1 ? { height: fit.height } : undefined}>
        <div
          ref={box}
          style={fit.scale < 1 ? { width: minWidth, transform: `scale(${fit.scale})`, transformOrigin: 'left top' } : undefined}
        />
      </div>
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
