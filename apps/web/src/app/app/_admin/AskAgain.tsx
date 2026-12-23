'use client';

import { usePreferences } from '../../../components/PreferencesProvider';
import styles from './Policy.module.css';

/** Publishing: does every member agree again, or was it only a small fix (owner, 23/12/2026)? */
export function AskAgain({ value, onChange }: { value: boolean; onChange: (askAgain: boolean) => void }) {
  const t = usePreferences().messages.policyEdit;
  const choice = (askAgain: boolean, title: string, sub: string) => (
    <button type="button" role="radio" aria-checked={value === askAgain} className={styles.choice} onClick={() => onChange(askAgain)}>
      <span className={styles.dot} />
      <span className={styles.rowText}>
        <span className={styles.choiceTitle}>{title}</span>
        <span className={styles.choiceSub}>{sub}</span>
      </span>
    </button>
  );
  return (
    <div role="radiogroup" aria-label={t.askWhat} className={styles.choices}>
      {choice(true, t.askAll, t.askAllSub)}
      {choice(false, t.askNone, t.askNoneSub)}
    </div>
  );
}
