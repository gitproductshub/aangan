'use client';

import { useState } from 'react';
import { Button } from '../../components/Button';
import { OneLine } from '../../components/OneLine';
import { usePreferences } from '../../components/PreferencesProvider';
import { useToast } from '../../components/Toast';
import { BackupCodes, TwoFactorCode, TwoFactorKey } from '../../components/TwoFactor';
import { fill } from '../../i18n/config';
import { api } from '../../lib/api';
import { loginErrorText } from '../../lib/login-errors';
import { useUnfinished } from '../../lib/unfinished';
import admin from './_admin/Admin.module.css';
import styles from './Settings.module.css';

interface Started {
  secret: string;
  qrSvg: string;
  pending: string;
}
/** key = the QR of a new authenticator; off / phone / codes = asks a code first, then: off, a new QR, new backup codes. */
type Mode = 'idle' | 'key' | 'off' | 'phone' | 'codes';

/**
 * Manage account > Two-step login (V4-10, V5-23): a member turns the authenticator on (scan the QR, type the first code) or
 * off (type a code), moves it to a new phone, or makes new backup codes (owner, 21 Dec 2026). Where Super Admin forced it
 * for the role (and for Super Admin / staff) it cannot be turned off.
 */
export function TwoFactorSettings({ enabled, forced, codesLeft, onChanged }: { enabled: boolean; forced: boolean; codesLeft: number; onChanged: () => void }) {
  const { messages } = usePreferences();
  const t = messages.twoFactor;
  const toast = useToast();
  const [mode, setMode] = useState<Mode>('idle');
  const [started, setStarted] = useState<Started | null>(null);
  const [shown, setShown] = useState<string[] | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const go = (next: Mode) => {
    setMode(next);
    setCode('');
    setError(null);
  };

  useUnfinished(mode !== 'idle', () => go('idle'), { hold: busy });
  // The new backup codes stand here until "I have saved them": Back changes nothing, like at login.
  useUnfinished(shown !== null, () => undefined, { hold: true });

  /** One request; its answer, or null after showing what went wrong. */
  const ask = async <T,>(path: string, body?: object): Promise<{ data: T } | null> => {
    setBusy(true);
    setError(null);
    const res = await api<T>(`/account/2fa/${path}`, { method: 'POST', body });
    setBusy(false);
    setCode('');
    if (res.ok) return { data: res.data };
    setError(loginErrorText(messages, res));
    return null;
  };

  const showKey = async (path: 'start' | 'replace', body?: object) => {
    const res = await ask<Started>(path, body);
    if (!res) return;
    setStarted(res.data);
    go('key');
  };

  const submit = async (value: string) => {
    if (mode === 'phone') return showKey('replace', { code: value });
    if (mode === 'off') {
      if (!(await ask('disable', { code: value }))) return;
      toast(`${t.settingsTitle}: ${t.off}`);
    } else {
      const res =
        mode === 'key' && started
          ? await ask<{ backupCodes: string[] }>('enable', { pending: started.pending, code: value })
          : await ask<{ backupCodes: string[] }>('backup-codes', { code: value });
      if (!res) return;
      if (mode === 'key') toast(enabled ? t.newPhoneDone : `${t.settingsTitle}: ${t.on}`);
      setShown(res.data.backupCodes);
    }
    go('idle');
    onChanged();
  };

  const help = { idle: enabled ? t.onSub : t.offSub, key: t.setupSub, off: t.enterToOff, phone: t.newPhoneSub, codes: t.newCodesSub }[mode];
  const button = { idle: '', key: enabled ? t.verify : t.enableBtn, off: t.disableBtn, phone: t.next, codes: t.next }[mode];
  return (
    <section className={styles.card} aria-label={t.settingsTitle}>
      <p className={styles.heading}>{shown ? t.codesTitle : t.settingsTitle}</p>
      <p className={styles.sub}>
        {shown ? (
          t.codesSub
        ) : (
          <>
            <span className={`${styles.badge} ${enabled ? '' : styles.badgeOff}`}>{enabled ? t.on : t.off}</span> {help}
          </>
        )}
      </p>
      {shown ? (
        <BackupCodes codes={shown} onDone={() => setShown(null)} />
      ) : mode !== 'idle' ? (
        <div className={styles.twoFactorBody}>
          {mode === 'key' && started ? <TwoFactorKey secret={started.secret} qrSvg={started.qrSvg} /> : null}
          <TwoFactorCode
            key={mode}
            value={code}
            onChange={(v) => {
              setCode(v);
              if (v) setError(null);
            }}
            onSubmit={(v) => void submit(v)}
            busy={busy}
            button={button}
            allowBackup={mode === 'off' || mode === 'phone'}
          />
          {error ? <OneLine className={styles.error}>{error}</OneLine> : null}
          <Button variant="outline" size="md" fullWidth disabled={busy} onClick={() => go('idle')}>
            {t.cancel}
          </Button>
        </div>
      ) : (
        <>
          {enabled ? <p className={styles.sub}>{fill(t.codesLeft, { n: codesLeft })}</p> : null}
          {forced ? <p className={styles.sub}>{t.forced}</p> : null}
          <div className={`${admin.stack} ${styles.gap}`}>
            {enabled ? (
              <>
                <Button variant="outline" size="md" fullWidth onClick={() => go('codes')}>
                  {t.newCodes}
                </Button>
                <Button variant="outline" size="md" fullWidth onClick={() => go('phone')}>
                  {t.newPhone}
                </Button>
              </>
            ) : null}
            {forced && enabled ? null : (
              <Button variant="outline" size="md" fullWidth disabled={busy} onClick={() => (enabled ? go('off') : void showKey('start'))}>
                {enabled ? t.turnOff : t.turnOn}
              </Button>
            )}
          </div>
          {error ? <OneLine className={styles.error}>{error}</OneLine> : null}
        </>
      )}
    </section>
  );
}
