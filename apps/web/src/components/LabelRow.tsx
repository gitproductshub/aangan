import type { ReactNode } from 'react';
import styles from './LabelRow.module.css';

interface LabelAction {
  text: string;
  disabled?: boolean;
  onClick: () => void;
}

/** The small link that opens a locked field again, e.g. "Change email" (owner rule 22/12/2026). Its parent is positioned. */
export function LabelLink({ text, disabled, onClick, className }: LabelAction & { className?: string }) {
  return (
    <button type="button" className={className ? `${styles.action} ${className}` : styles.action} disabled={disabled} onClick={onClick}>
      {text}
    </button>
  );
}

/** A field's label, with an optional link at its right end. */
export function LabelRow({ children, action }: { children: ReactNode; action?: LabelAction }) {
  return (
    <div className={styles.row}>
      {children}
      {action ? <LabelLink {...action} /> : null}
    </div>
  );
}
