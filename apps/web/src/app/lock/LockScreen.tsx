'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Brand } from '../../components/Brand';
import { Button } from '../../components/Button';
import { LanguageSwitch } from '../../components/LanguageSwitch';
import { OneLine } from '../../components/OneLine';
import { usePreferences } from '../../components/PreferencesProvider';
import { ThemeToggle } from '../../components/ThemeToggle';
import { api } from '../../lib/api';
import { loginErrorText } from '../../lib/login-errors';
import styles from './Lock.module.css';

/**
 * "Aap nahi the?" (device lock, V5-23). The email link opens this page; nothing happens until the person presses the
 * button (an email scanner that opens links cannot lock the account by itself).
 */
export function LockScreen() {
  const { messages } = usePreferences();
  const t = messages.lock;
  const [token, setToken] = useState<string | null>(null);
  const [state, setState] = useState<'ask' | 'busy' | 'done'>('ask');
  const [error, setError] = useState<string | null>(null);

  // The token is read from the address once and removed from it (history, screenshots).
  useEffect(() => {
    const url = new URL(window.location.href);
    setToken(url.searchParams.get('t') ?? '');
    url.searchParams.delete('t');
    window.history.replaceState(null, '', url.pathname + url.hash);
  }, []);

  const lock = async () => {
    if (!token) return;
    setState('busy');
    setError(null);
    const res = await api('/auth/lock', { method: 'POST', body: { token } });
    if (res.ok) return setState('done');
    setState('ask');
    setError(loginErrorText(messages, res));
  };

  return (
    <div className={styles.root} data-surface="panel">
      <header className={styles.header}>
        <Brand />
        <div className={styles.headerRight}>
          <LanguageSwitch />
          <ThemeToggle />
        </div>
      </header>
      <main className={styles.main}>
        <div className={styles.card}>
          <h1 className={styles.title}>{t.title}</h1>
          {state === 'done' ? (
            <>
              <p className={styles.sub} role="status">
                {t.done}
              </p>
              <Link href="/" className={styles.back}>
                {t.home}
              </Link>
            </>
          ) : (
            <>
              <p className={styles.sub}>{t.sub}</p>
              {token === '' ? <OneLine className={styles.error}>{t.invalid}</OneLine> : null}
              {error ? <OneLine className={styles.error}>{error}</OneLine> : null}
              <Button variant="primary" size="lg" fullWidth disabled={!token || state === 'busy'} onClick={() => void lock()}>
                {t.button}
              </Button>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
