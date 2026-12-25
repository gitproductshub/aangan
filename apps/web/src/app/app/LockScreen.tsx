'use client';

import { useRef, useState } from 'react';
import { OneLine } from '../../components/OneLine';
import { usePreferences } from '../../components/PreferencesProvider';
import { useToast } from '../../components/Toast';
import { TwoFactorCode } from '../../components/TwoFactor';
import { fill } from '../../i18n/config';
import { api } from '../../lib/api';
import { loginErrorText } from '../../lib/login-errors';
import { initials } from '../../lib/panel-nav';
import styles from './LockScreen.module.css';
import { LOCK, StateFrame } from './StateScreen';

/**
 * Super Admin / staff after 30 minutes without use (owner, 25/12/2026; Phase 2.9): only the code of the authenticator app
 * opens it again, on the same page. No backup code here. 5 wrong codes, or "Log out" = login page.
 */
export function LockScreen({ name }: { name: string }) {
  const { messages } = usePreferences();
  const t = messages.lockScreen;
  const toast = useToast();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sending = useRef(false);

  const open = async (value: string) => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    const res = await api('/auth/unlock', { method: 'POST', body: { code: value } });
    const ended = !res.ok && res.error.code === 'UNLOCK_ENDED';
    if (ended) toast(t.ended);
    // AppGate asks who is there now: the page again, or the login page.
    if (res.ok || ended) return window.dispatchEvent(new Event('aangan:profile'));
    sending.current = false;
    setBusy(false);
    setCode('');
    const left = res.error.attemptsLeft;
    setError(left === undefined ? loginErrorText(messages, res) : left === 1 ? t.wrongOne : fill(t.wrong, { n: left }));
  };

  return (
    <StateFrame icon={LOCK} title={t.title} sub={t.sub}>
      <div className={styles.who}>
        <span className={styles.avatar} aria-hidden="true">
          {initials(name)}
        </span>
        <p className={styles.name}>{name}</p>
      </div>
      <TwoFactorCode
        value={code}
        onChange={(v) => {
          setCode(v);
          if (v) setError(null);
        }}
        onSubmit={(v) => void open(v)}
        busy={busy}
        button={t.open}
      />
      {error ? <OneLine className={styles.error}>{error}</OneLine> : null}
    </StateFrame>
  );
}
