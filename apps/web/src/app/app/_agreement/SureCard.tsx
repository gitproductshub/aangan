'use client';

import { useEffect, useState } from 'react';
import { Button } from '../../../components/Button';
import { usePreferences } from '../../../components/PreferencesProvider';
import type { Locale } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { DialogFrame } from '../_admin/DialogFrame';
import { TickBox } from '../_admin/TickBox';
import property from '../_property/Property.module.css';
import styles from './Agreement.module.css';
import { type AgreementKind, agreementWrong, type Terms, type Ticks } from './agreement-types';
import { TermList } from './TermList';

/**
 * The last look before an agreement is sent or accepted (V4-3, V4-4): the terms once more, Aangan's own line in a box, and two boxes to tick.
 * The button is off until both are ticked; when they were ticked goes into the record. `send` gives the error code, or null when it is done.
 */
export function SureCard({ title, sub, terms, kind = 'OWNER_BROKER', boxes, button, send, onClose }: { title: string; sub?: string; terms: Terms | null; kind?: AgreementKind; boxes: [string, string]; button: string; send: (ticks: Ticks) => Promise<string | null>; onClose: () => void }) {
  const { messages, locale } = usePreferences();
  const t = messages.agreement;
  const [line, setLine] = useState<Record<Locale, string> | null>(null);
  const [ticked, setTicked] = useState<[number | null, number | null]>([null, null]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    void api<Record<Locale, string>>('/agreements/line').then((res) => (res.ok ? setLine(res.data) : setError(t.wrong.FAIL)));
  }, [t]);
  const [first, second] = ticked;
  const go = async () => {
    if (first === null || second === null) return;
    setBusy(true);
    setError(null);
    const ago = (at: number) => Math.min(86_400, Math.max(0, Math.round((Date.now() - at) / 1000)));
    const wrong = await send({ terms: ago(first), money: ago(second), lang: locale });
    if (wrong === null) return;
    setBusy(false);
    setError(agreementWrong(wrong, t.wrong));
  };
  return (
    <DialogFrame title={title} busy={busy} error={error} onClose={onClose}>
      {sub ? <p className={property.askText}>{sub}</p> : null}
      {terms ? <TermList terms={terms} kind={kind} /> : null}
      <AanganLine text={line?.[locale] ?? '…'} />
      <div className={styles.boxes}>
        {boxes.map((label, i) => (
          <button key={label} type="button" role="checkbox" aria-checked={ticked[i] !== null} disabled={busy || line === null} className={styles.box} onClick={() => setTicked(([a, b]) => (i === 0 ? [a === null ? Date.now() : null, b] : [a, b === null ? Date.now() : null]))}>
            <TickBox />
            {label}
          </button>
        ))}
      </div>
      <Button fullWidth disabled={busy || first === null || second === null} aria-busy={busy} onClick={() => void go()}>
        {button}
      </Button>
    </DialogFrame>
  );
}

/** V4-1: on every agreement, nobody can take it away. */
export function AanganLine({ text }: { text: string }) {
  const t = usePreferences().messages.agreement;
  return (
    <p className={styles.line}>
      <b>{t.lineTitle}</b>
      {text}
    </p>
  );
}
