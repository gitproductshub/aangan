'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { OneLine } from '../../components/OneLine';
import { usePreferences } from '../../components/PreferencesProvider';
import { TwoFactorCode, TwoFactorKey } from '../../components/TwoFactor';
import { api } from '../../lib/api';
import { loginErrorText } from '../../lib/login-errors';
import styles from './Login.module.css';

interface Screen {
  step: 'verify' | 'setup' | null;
  secret?: string;
  qrSvg?: string;
}

/**
 * The authenticator step of a login (V4-10, V5-23): after the email code or Google, Super Admin / staff (and members
 * whose 2FA is on) type the 6-digit code; the first time they scan a QR code to make one. The half-done login lives in
 * an httpOnly cookie, so this card only asks the server what to show. `onBack` returns to the normal login card.
 */
export function TwoFactorCard({ first, onBack }: { first: 'verify' | 'setup'; onBack: () => void }) {
  const { messages } = usePreferences();
  const t = messages.twoFactor;
  const router = useRouter();
  const [screen, setScreen] = useState<Screen>({ step: first });
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sending = useRef(false);

  useEffect(() => {
    let cancelled = false;
    void api<Screen>('/auth/2fa').then((res) => {
      if (cancelled) return;
      if (res.ok && res.data.step) return setScreen(res.data);
      // No half-done login any more (too long, or another tab finished it): back to the login card.
      onBack();
    });
    return () => {
      cancelled = true;
    };
  }, [onBack]);

  const submit = async (value: string) => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    const res = await api('/auth/2fa/complete', { method: 'POST', body: { code: value } });
    if (res.ok) return router.replace('/app');
    sending.current = false;
    setBusy(false);
    setCode('');
    if (res.error.code === 'TWO_FACTOR_EXPIRED') return onBack();
    setError(loginErrorText(messages, res));
  };

  const cancel = async () => {
    await api('/auth/2fa/cancel', { method: 'POST' });
    onBack();
  };

  const setup = screen.step === 'setup';
  return (
    <div className={`${styles.glass} ${styles.form}`}>
      <div className={styles.intro}>
        <h1 className={styles.title}>{setup ? t.setupTitle : t.title}</h1>
        <p className={styles.sub}>{setup ? t.setupSub : t.verifySub}</p>
      </div>
      {setup && screen.secret && screen.qrSvg ? <TwoFactorKey secret={screen.secret} qrSvg={screen.qrSvg} /> : null}
      <TwoFactorCode value={code} onChange={(v) => { setCode(v); setError(null); }} onSubmit={(v) => void submit(v)} busy={busy} button={t.verify} />
      {error ? <OneLine className={styles.error}>{error}</OneLine> : null}
      <button type="button" className={styles.link} onClick={() => void cancel()}>
        {t.cancel}
      </button>
    </div>
  );
}
