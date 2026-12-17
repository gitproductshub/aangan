'use client';

import { type FormEvent, useId, useRef } from 'react';
import { cleanOtpInput } from '@aangan/validation';
import { usePreferences } from './PreferencesProvider';
import styles from './TwoFactor.module.css';

/** The QR code and the key to type, for the authenticator app (login setup and Settings). */
export function TwoFactorKey({ secret, qrSvg }: { secret: string; qrSvg: string }) {
  const { messages } = usePreferences();
  const t = messages.twoFactor;
  return (
    <div className={styles.keyBox}>
      {/* The QR image comes from our own API as SVG text; shown as an image, so it cannot run anything. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className={styles.qr} alt={t.qrAlt} src={`data:image/svg+xml;utf8,${encodeURIComponent(qrSvg)}`} />
      <p className={styles.keyLabel}>{t.keyLabel}</p>
      <p className={styles.key}>{secret.replace(/(.{4})/g, '$1 ').trim()}</p>
    </div>
  );
}

/**
 * The 6-digit authenticator code: digits only, the 6th digit sends by itself (owner rule 16 Dec), the button works too.
 * `busy` = a request is running (one at a time).
 */
export function TwoFactorCode({
  value,
  onChange,
  onSubmit,
  busy,
  button,
}: {
  value: string;
  onChange: (next: string) => void;
  onSubmit: (code: string) => void;
  busy: boolean;
  button: string;
}) {
  const { messages } = usePreferences();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (value.length === 6 && !busy) onSubmit(value);
  };
  return (
    <form onSubmit={submit} noValidate>
      <label htmlFor={id} className={styles.label}>
        {messages.twoFactor.codeLabel}
      </label>
      <div className={styles.codeRow}>
        <input
          id={id}
          ref={input}
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          data-field
          autoFocus
          placeholder="••••••"
          className={styles.codeInput}
          value={value}
          onChange={(e) => {
            const next = cleanOtpInput(e.target.value);
            onChange(next);
            if (next.length === 6 && !busy) onSubmit(next);
          }}
        />
        <button type="submit" className={`${styles.go} ${value.length === 6 ? styles.goReady : ''}`} disabled={busy || value.length !== 6} aria-busy={busy}>
          {busy ? messages.twoFactor.verifying : button}
        </button>
      </div>
    </form>
  );
}
