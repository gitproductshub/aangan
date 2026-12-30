'use client';

import { type FormEvent, useId, useRef, useState } from 'react';
import { cleanBackupInput, cleanOtpInput, isBackupCode, isOtp } from '@aangan/validation';
import { fill } from '../i18n/config';
import { dateText } from '../lib/date';
import { codesPdf, codesText, pdfTexts, saveFile } from '../lib/save-codes';
import { Button } from './Button';
import { usePreferences } from './PreferencesProvider';
import { useToast } from './Toast';
import styles from './TwoFactor.module.css';

/** The QR code and the key to type, for the authenticator app (login setup and Settings). */
export function TwoFactorKey({ secret, qrSvg }: { secret: string; qrSvg: string }) {
  const { messages } = usePreferences();
  const t = messages.twoFactor;
  return (
    <div className={styles.keyBox}>
      {/* The QR image comes from our own API as SVG text; shown as an image, so it cannot run anything. */}
      <img className={styles.qr} alt={t.qrAlt} src={`data:image/svg+xml;utf8,${encodeURIComponent(qrSvg)}`} />
      <p className={styles.keyLabel}>{t.keyLabel}</p>
      <p className={styles.key}>{secret.replace(/(.{4})/g, '$1 ').trim()}</p>
    </div>
  );
}

/**
 * The 6-digit authenticator code: digits only, the last digit sends by itself (owner rule 16 Dec), the button works too.
 * `busy` = a request is running (one at a time). `allowBackup` adds "Use a backup code": the same box takes 10 digits.
 */
export function TwoFactorCode({
  value,
  onChange,
  onSubmit,
  busy,
  button,
  allowBackup = false,
}: {
  value: string;
  onChange: (next: string) => void;
  onSubmit: (code: string) => void;
  busy: boolean;
  button: string;
  allowBackup?: boolean;
}) {
  const { messages } = usePreferences();
  const t = messages.twoFactor;
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [backup, setBackup] = useState(false);
  const full = (code: string) => (backup ? isBackupCode(code) : isOtp(code));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (full(value) && !busy) onSubmit(value);
  };
  return (
    <form onSubmit={submit} noValidate>
      <label htmlFor={id} className={styles.label}>
        {backup ? t.backupLabel : t.codeLabel}
      </label>
      <div className={styles.codeRow}>
        <input
          id={id}
          ref={input}
          type="text"
          inputMode="numeric"
          autoComplete={backup ? 'off' : 'one-time-code'}
          data-field
          autoFocus
          placeholder={backup ? '••••••••••' : '••••••'}
          className={`${styles.codeInput} ${backup ? styles.long : ''}`}
          value={value}
          onChange={(e) => {
            const next = backup ? cleanBackupInput(e.target.value) : cleanOtpInput(e.target.value);
            onChange(next);
            if (full(next) && !busy) onSubmit(next);
          }}
        />
        <button type="submit" className={`${styles.go} ${full(value) ? styles.goReady : ''}`} disabled={busy || !full(value)} aria-busy={busy}>
          {busy ? t.verifying : button}
        </button>
      </div>
      {allowBackup ? (
        <button
          type="button"
          className={styles.swap}
          disabled={busy}
          onClick={() => {
            setBackup(!backup);
            onChange('');
            input.current?.focus();
          }}
        >
          {backup ? t.backupNot : t.backupUse}
        </button>
      ) : null}
    </form>
  );
}

/** The 10 backup codes, shown this one time (owner, 21 Dec 2026): save them as a file or copy them, then "I have saved them". */
export function BackupCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const { brand, messages } = usePreferences();
  const t = messages.twoFactor;
  const toast = useToast();
  const lines = codes.map((c) => c.replace(/(\d{5})(\d{5})/, '$1 $2'));
  const copy = () =>
    navigator.clipboard.writeText(lines.join('\n')).then(
      () => toast(t.codesCopied),
      // Not allowed in this browser: the codes can still be selected and written down.
      () => undefined,
    );
  const save = (pdf: boolean, txt: boolean) => {
    const now = new Date().toISOString();
    const date = dateText(now);
    const name = `${brand.latin.replace(/[^\w-]+/g, '-')}-backup-codes-${date.split('/').reverse().join('-')}`;
    // The PDF is always in English (its built-in fonts know no Hindi / Gujarati letters), the TXT in the member's language.
    if (pdf) saveFile(`${name}.pdf`, 'application/pdf', codesPdf({ ...pdfTexts(date, brand.latin), codes: lines }));
    // UTF-8 mark first: old Windows programs then show Hindi / Gujarati right.
    const saveTxt = () => saveFile(`${name}.txt`, 'text/plain;charset=utf-8', `\uFEFF${codesText({ title: t.codesFileTitle, notes: [t.codesFileNote, fill(t.codesFileDate, { d: date })], codes: lines })}`);
    // Two at the very same moment: some browsers keep only one.
    if (txt) setTimeout(saveTxt, pdf ? 400 : 0);
  };
  return (
    <div className={styles.codesBox}>
      <ul className={`${styles.keyBox} ${styles.codes}`} aria-label={t.codesTitle}>
        {lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <div className={styles.saveRow}>
        <Button variant="outline" size="md" onClick={() => save(true, false)}>
          {t.codesPdf}
        </Button>
        <Button variant="outline" size="md" onClick={() => save(false, true)}>
          {t.codesTxt}
        </Button>
      </div>
      <Button variant="outline" size="md" fullWidth onClick={() => save(true, true)}>
        {t.codesBoth}
      </Button>
      <Button variant="outline" size="md" fullWidth onClick={() => void copy()}>
        {t.codesCopy}
      </Button>
      <Button fullWidth onClick={onDone}>
        {t.codesDone}
      </Button>
    </div>
  );
}
