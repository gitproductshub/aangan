import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from 'react';
import styles from './Chip.module.css';

/** A choice the user can tap on and off (filters). */
export function Chip({
  selected,
  type = 'button',
  className,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { selected: boolean }) {
  return (
    <button type={type} aria-pressed={selected} className={[styles.chip, className].filter(Boolean).join(' ')} {...rest} />
  );
}

export function ChipGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className={styles.group}>
      {children}
    </div>
  );
}

/** Small grey info label, e.g. "8 enquiries". */
export function Tag(props: HTMLAttributes<HTMLSpanElement>) {
  return <span {...props} className={[styles.tag, props.className].filter(Boolean).join(' ')} />;
}

export type BadgeTone = 'warn' | 'info' | 'ok' | 'verified' | 'bad' | 'off';

/** Status label, e.g. New (warn), Visit (info), Talked (ok), Verified. */
export function Badge({ tone, ...rest }: HTMLAttributes<HTMLSpanElement> & { tone: BadgeTone }) {
  return <span {...rest} className={[styles.badge, styles[tone], rest.className].filter(Boolean).join(' ')} />;
}
