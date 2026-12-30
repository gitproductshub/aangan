'use client';

import { useState } from 'react';
import { Button } from '../../../components/Button';
import { Icon } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import type { ApiResult } from '../../../lib/api';
import { CHECK } from './DialogFrame';
import { ReasonDialog } from './ReasonDialog';
import styles from './ResetToDefault.module.css';

/** One setting that goes back: how it is now, and how Aangan came with it. */
export interface ResetLine {
  label: string;
  now: string;
  standard: string;
}

/**
 * "Reset to default" under the settings of one card (owner, 24/12/2026). Says so when nothing was changed; otherwise it first
 * shows what goes back to what, then asks for the authenticator code like every change (`reason`: and why). The starting values come from the server.
 */
export function ResetToDefault<T>({ lines, sub, reason = false, send, onDone }: { lines: ResetLine[]; sub: string; reason?: boolean; send: (reason: string) => Promise<ApiResult<T>>; onDone: (data: T) => void }) {
  const { messages } = usePreferences();
  const t = messages.reset;
  const toast = useToast();
  const [asking, setAsking] = useState(false);
  if (lines.length === 0 && !asking) {
    return (
      <p className={styles.same}>
        <Icon path={CHECK} size={16} strokeWidth={2.6} />
        {t.same}
      </p>
    );
  }
  return (
    <>
      <Button variant="outline" fullWidth className={styles.button} onClick={() => setAsking(true)}>
        {t.button}
      </Button>
      {asking ? (
        <ReasonDialog<T>
          title={t.title}
          sub={sub}
          button={t.button}
          noReason={!reason}
          blocked={lines.length === 0}
          send={send}
          onClose={() => setAsking(false)}
          onDone={(data) => {
            setAsking(false);
            toast(t.done);
            onDone(data);
          }}
        >
          <dl className={styles.lines}>
            {lines.map((l, i) => (
              <div key={`${l.label} ${i}`} className={styles.line}>
                <dt>{l.label}</dt>
                <dd>
                  <span className={styles.now}>{l.now}</span>
                  <span className={styles.next}>
                    <span aria-hidden="true">→</span>
                    <b>{l.standard}</b>
                  </span>
                </dd>
              </div>
            ))}
          </dl>
        </ReasonDialog>
      ) : null}
    </>
  );
}
