'use client';

import { useEffect } from 'react';
import { en } from '../i18n/en';
import { gu } from '../i18n/gu';
import { hi } from '../i18n/hi';
import { reportError, startErrorReporting } from '../lib/error-reporting';

const TEXTS = { en: en.system, hi: hi.system, gu: gu.system };

/** Last safety net: a crash in the page frame itself. It cannot use the site's styles or language switch, so it reads the saved language. */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    reportError(error, error.digest);
    void startErrorReporting();
  }, [error]);
  const saved = typeof document === 'undefined' ? '' : (document.cookie.match(/(?:^|; )aangan_lang=([^;]*)/)?.[1] ?? '');
  const lang = saved === 'hi' || saved === 'gu' ? saved : 'en';
  const t = TEXTS[lang];
  return (
    <html lang={lang}>
      <body style={{ margin: 0, minHeight: '100dvh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20, fontFamily: 'system-ui, sans-serif', background: '#fff', color: '#111a1e' }}>
        <main style={{ maxWidth: 420, width: '100%', textAlign: 'center', padding: '32px 20px', border: '1px dashed #e3eaee', borderRadius: 20 }}>
          <h1 style={{ margin: 0, fontSize: '1.0625rem', fontWeight: 800 }}>{t.errorTitle}</h1>
          <p style={{ margin: '6px 0 0', fontSize: '.875rem', color: '#5f6f76' }}>{t.errorSub}</p>
          <button
            type="button"
            onClick={reset}
            style={{ marginTop: 16, minHeight: 48, padding: '0 24px', border: 0, borderRadius: 14, background: '#00bcd4', color: '#002b36', font: 'inherit', fontWeight: 800 }}
          >
            {t.tryAgain}
          </button>
          {error.digest ? <p style={{ fontSize: '.75rem' }}>{`${t.errorId}: ${error.digest}`}</p> : null}
        </main>
      </body>
    </html>
  );
}
