'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { OneLine } from '../../components/OneLine';
import { usePreferences } from '../../components/PreferencesProvider';
import { useToast } from '../../components/Toast';
import { BackupCodes, TwoFactorCode, TwoFactorKey } from '../../components/TwoFactor';
import { api } from '../../lib/api';
import { dropLayers } from '../../lib/back-guard';
import { loginErrorText } from '../../lib/login-errors';
import { useBackGuard } from '../../lib/useBackGuard';
import styles from './Login.module.css';

interface Screen {
  step: 'verify' | 'setup' | null;
  secret?: string;
  qrSvg?: string;
}

/** The server keeps a half-done login for 10 minutes (TWO_FACTOR_TICKET_SECONDS); then this card goes back to login by itself. */
const TIME_LIMIT_MS = 10 * 60_000;

/**
 * The authenticator step of a login (V4-10, V5-23): after the email code or Google, Super Admin / staff (and members
 * whose 2FA is on) type the 6-digit code; the first time they scan a QR code to make one. The half-done login lives in
 * an httpOnly cookie, so this card only asks the server what to show. `onBack` returns to the normal login card.
 */
export function TwoFactorCard({ first, onBack: backToLogin }: { first: 'verify' | 'setup'; onBack: () => void }) {
  const { messages } = usePreferences();
  const t = messages.twoFactor;
  const router = useRouter();
  // Out of this card, either way: Back is not held any more.
  const onBack = useCallback(() => void dropLayers('twoFactor').then(backToLogin), [backToLogin]);
  const toast = useToast();
  const [screen, setScreen] = useState<Screen>({ step: first });
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sending = useRef(false);
  // Owner rule 17 Dec: Back (browser, Android gesture) or Cancel first asks "Stop logging in?"; No keeps this card.
  const [asking, setAsking] = useState(false);
  // The first setup: logged in already, and the backup codes stand here until "I have saved them". Back changes nothing then.
  const [codes, setCodes] = useState<string[] | null>(null);
  const saving = codes !== null;
  const ask = useCallback(() => setAsking(!saving), [saving]);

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

  const openPanel = () => void dropLayers('twoFactor').then(() => router.replace('/app'));
  const submit = async (value: string) => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    const res = await api<{ backupCodes?: string[] }>('/auth/2fa/complete', { method: 'POST', body: { code: value } });
    if (res.ok) return res.data.backupCodes ? setCodes(res.data.backupCodes) : openPanel();
    sending.current = false;
    setBusy(false);
    setCode('');
    if (res.error.code === 'TWO_FACTOR_EXPIRED') return onBack();
    setError(loginErrorText(messages, res));
  };

  // `?step=2fa` leaves the address, so a reload shows the normal login. Before the layers of the hold on Back are laid (they
  // copy the address), and with Next.js's own note kept in the entry: without it the router would load the login page again
  // while the panel opens, and the login card showed for a moment.
  useLayoutEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has('step')) return;
    url.searchParams.delete('step');
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
  }, []);
  useBackGuard('twoFactor', asking, ask);

  // Ten minutes after this card opened: the half-done login is over, back to the login screen (owner, 17 Dec).
  useEffect(() => {
    if (saving) return;
    const deadline = Date.now() + TIME_LIMIT_MS;
    let done = false;
    const expire = () => {
      if (done || Date.now() < deadline) return;
      done = true;
      void api('/auth/2fa/cancel', { method: 'POST' });
      toast(messages.system.timeUp);
      onBack();
    };
    const timer = window.setTimeout(expire, TIME_LIMIT_MS + 50);
    // A phone that slept: the timer may be late, so also check when the person comes back.
    const back = () => document.visibilityState !== 'hidden' && expire();
    document.addEventListener('visibilitychange', back);
    window.addEventListener('focus', back);
    return () => {
      done = true;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', back);
      window.removeEventListener('focus', back);
    };
  }, [saving, onBack, toast, messages.system.timeUp]);

  const stay = useCallback(() => setAsking(false), []);
  const cancel = async () => {
    setAsking(false);
    await api('/auth/2fa/cancel', { method: 'POST' });
    onBack();
  };

  if (codes) {
    return (
      <div className={`${styles.glass} ${styles.form} ${styles.together}`}>
        <div className={styles.intro}>
          <h1 className={styles.title}>{t.codesTitle}</h1>
          <p className={styles.sub}>{t.codesSub}</p>
        </div>
        <BackupCodes codes={codes} onDone={openPanel} />
      </div>
    );
  }
  const setup = screen.step === 'setup';
  return (
    <div className={`${styles.glass} ${styles.form}`}>
      <div className={styles.intro}>
        <h1 className={styles.title}>{setup ? t.setupTitle : t.title}</h1>
        <p className={styles.sub}>{setup ? t.setupSub : t.verifySub}</p>
      </div>
      {setup && screen.secret && screen.qrSvg ? <TwoFactorKey secret={screen.secret} qrSvg={screen.qrSvg} /> : null}
      <TwoFactorCode value={code} onChange={(v) => { setCode(v); setError(null); }} onSubmit={(v) => void submit(v)} busy={busy} button={t.verify} allowBackup={!setup} />
      {error ? <OneLine className={styles.error}>{error}</OneLine> : null}
      <button type="button" className={styles.link} onClick={() => setAsking(true)}>
        {t.cancel}
      </button>
      {asking ? (
        <ConfirmDialog title={t.leaveTitle} sub={t.leaveSub} stay={t.leaveStay} leave={t.leaveYes} onStay={stay} onLeave={() => void cancel()} />
      ) : null}
    </div>
  );
}
