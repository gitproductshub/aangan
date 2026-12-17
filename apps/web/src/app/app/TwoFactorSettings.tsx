'use client';

import { useState } from 'react';
import { Button } from '../../components/Button';
import { OneLine } from '../../components/OneLine';
import { usePreferences } from '../../components/PreferencesProvider';
import { useToast } from '../../components/Toast';
import { TwoFactorCode, TwoFactorKey } from '../../components/TwoFactor';
import { api } from '../../lib/api';
import { loginErrorText } from '../../lib/login-errors';
import styles from './Settings.module.css';

interface Started {
  secret: string;
  qrSvg: string;
  pending: string;
}

/**
 * Settings > Two-step login (V4-10, V5-23): a member turns the authenticator on (scan the QR, type the first code) or
 * off (type a code). Where Super Admin forced it for the role (and for Super Admin / staff) it cannot be turned off.
 */
export function TwoFactorSettings({ enabled, forced, onChanged }: { enabled: boolean; forced: boolean; onChanged: () => void }) {
  const { messages } = usePreferences();
  const t = messages.twoFactor;
  const toast = useToast();
  const [mode, setMode] = useState<'idle' | 'on' | 'off'>('idle');
  const [started, setStarted] = useState<Started | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    setMode('idle');
    setStarted(null);
    setCode('');
    setError(null);
  };

  const begin = async (next: 'on' | 'off') => {
    setBusy(true);
    setError(null);
    if (next === 'on') {
      const res = await api<Started>('/account/2fa/start', { method: 'POST' });
      setBusy(false);
      if (!res.ok) return setError(loginErrorText(messages, res));
      setStarted(res.data);
    } else setBusy(false);
    setCode('');
    setMode(next);
  };

  const submit = async (value: string) => {
    setBusy(true);
    setError(null);
    const res =
      mode === 'on' && started
        ? await api('/account/2fa/enable', { method: 'POST', body: { pending: started.pending, code: value } })
        : await api('/account/2fa/disable', { method: 'POST', body: { code: value } });
    setBusy(false);
    if (!res.ok) {
      setCode('');
      return setError(loginErrorText(messages, res));
    }
    toast(`${t.settingsTitle}: ${mode === 'on' ? t.on : t.off}`);
    close();
    onChanged();
  };

  return (
    <section className={styles.card} aria-label={t.settingsTitle}>
      <p className={styles.heading}>{t.settingsTitle}</p>
      <p className={styles.sub}>
        <span className={`${styles.badge} ${enabled ? '' : styles.badgeOff}`}>{enabled ? t.on : t.off}</span> {mode === 'off' ? t.enterToOff : enabled ? t.onSub : t.offSub}
      </p>
      {mode !== 'idle' ? (
        <div className={styles.twoFactorBody}>
          {mode === 'on' && started ? <TwoFactorKey secret={started.secret} qrSvg={started.qrSvg} /> : null}
          <TwoFactorCode value={code} onChange={(v) => { setCode(v); setError(null); }} onSubmit={(v) => void submit(v)} busy={busy} button={mode === 'on' ? t.enableBtn : t.disableBtn} />
          {error ? <OneLine className={styles.error}>{error}</OneLine> : null}
          <Button variant="outline" size="md" fullWidth disabled={busy} onClick={close}>
            {t.cancel}
          </Button>
        </div>
      ) : forced ? (
        <p className={styles.sub}>{t.forced}</p>
      ) : (
        <Button variant="outline" size="md" fullWidth className={styles.gap} disabled={busy} onClick={() => void begin(enabled ? 'off' : 'on')}>
          {enabled ? t.turnOff : t.turnOn}
        </Button>
      )}
    </section>
  );
}
