'use client';

import { type ReactNode, useEffect, useRef } from 'react';
import { Icon, ICON } from '../../../components/icons';
import { OneLine } from '../../../components/OneLine';
import { useMessages } from '../../../components/PreferencesProvider';
import { type LeaveText, useUnfinished } from '../../../lib/unfinished';
import { useScrollLock } from '../../../lib/useScrollLock';
import dialog from '../Settings.module.css';
import styles from './Admin.module.css';

export const CHECK = 'M5 12l5 5l10-10';
const LOCK = 'M6 11h12v9H6zM8 11V7a4 4 0 0 1 8 0v4';

/** The frame of every Super Admin question: icon, title, X, Escape, focus inside and back, one error line; Back asks first. */
export function DialogFrame({
  title,
  danger = false,
  icon = danger ? LOCK : CHECK,
  wide,
  busy,
  error,
  onClose,
  onLeave = onClose,
  leaveText,
  asking = false,
  children,
}: {
  title: string;
  danger?: boolean;
  icon?: string;
  /** Room for a long text (Terms / Privacy), or for three languages side by side. */
  wide?: 'text' | 'languages';
  busy: boolean;
  error: string | null;
  onClose: () => void;
  /** Back and then "Yes, cancel", where that is not the same as X. */
  onLeave?: () => void;
  /** Its own words for that question. */
  leaveText?: LeaveText;
  /** The card is asking something itself now: Back changes nothing. */
  asking?: boolean;
  children: ReactNode;
}) {
  const close = useMessages().common.close;
  const box = useRef<HTMLElement>(null);
  useScrollLock();
  useUnfinished(true, onLeave, { hold: busy || asking, text: leaveText });
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    box.current?.querySelector<HTMLElement>('input, [data-first]')?.focus();
    return () => opener?.focus();
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !busy && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  return (
    <div className={dialog.backdrop}>
      <section ref={box} role="dialog" aria-modal="true" aria-label={title} className={`${dialog.dialog} ${danger ? '' : dialog.brandDialog} ${wide ? styles.wide : ''} ${wide === 'languages' ? styles.widest : ''}`}>
        <div className={dialog.dHead}>
          <span className={dialog.dIcon}>
            <Icon path={icon} size={20} />
          </span>
          <h2 className={`${dialog.dTitle} ${styles.dialogTitle}`}>{title}</h2>
          <button type="button" className={dialog.dClose} aria-label={close} disabled={busy} onClick={onClose}>
            <Icon path={ICON.close} size={20} strokeWidth={2.2} />
          </button>
        </div>
        <div className={dialog.dBody}>
          {children}
          {error ? <OneLine className={dialog.error}>{error}</OneLine> : null}
        </div>
      </section>
    </div>
  );
}
