'use client';

import { type ReactNode, useState } from 'react';
import { Button } from '../../../components/Button';
import { usePreferences } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import type { api } from '../../../lib/api';
import { useUnfinished } from '../../../lib/unfinished';
import settings from '../Settings.module.css';
import styles from './AgreementRules.module.css';
import { ReasonDialog } from './ReasonDialog';
import { type ResetLine, ResetToDefault } from './ResetToDefault';

/**
 * One card of "Aangan control" (Phase 10.10): its settings in `children`, then Save, which lists what changes and asks for the reason and the
 * authenticator code, and "Reset to default". `T` = what is sent; the card itself keeps what is typed and forgets it in `onSaved`.
 */
export function SaveCard<T>({
  title,
  sub,
  value,
  standard,
  linesTo,
  good = true,
  save,
  ask,
  askSub,
  send,
  onSaved,
  children,
}: {
  title: string;
  sub: string;
  /** What stands in the card now. */
  value: T;
  standard: T;
  /** What is different between the saved one and this one. */
  linesTo: (to: T) => ResetLine[];
  good?: boolean;
  save: string;
  ask: string;
  askSub: string;
  send: (value: T, reason: string) => ReturnType<typeof api>;
  onSaved: () => void;
  children: ReactNode;
}) {
  const { messages } = usePreferences();
  const toast = useToast();
  const [asking, setAsking] = useState(false);
  const changes = good ? linesTo(value) : [];
  useUnfinished(changes.length > 0 || !good, 'page');
  return (
    <section className={`${settings.card} ${styles.card}`} aria-label={title}>
      <p className={settings.heading}>{title}</p>
      <p className={settings.sub}>{sub}</p>
      {children}
      <Button fullWidth disabled={changes.length === 0} onClick={() => setAsking(true)}>
        {save}
      </Button>
      <ResetToDefault sub={askSub} lines={linesTo(standard)} send={(reason) => send(standard, reason)} onDone={onSaved} />
      {asking ? (
        <ReasonDialog
          title={ask}
          sub={`${changes.map((l) => `${l.label}: ${l.now} → ${l.standard}`).join('. ')}. ${askSub}`}
          button={save}
          send={(reason) => send(value, reason)}
          onClose={() => setAsking(false)}
          onDone={() => {
            setAsking(false);
            toast(messages.settings.saved);
            onSaved();
          }}
        />
      ) : null}
    </section>
  );
}
