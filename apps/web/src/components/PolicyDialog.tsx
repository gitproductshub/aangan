'use client';

import { useEffect, useRef } from 'react';
import { type PolicySource, policyVersionText } from '../lib/policy';
import { useBackCloses } from '../lib/unfinished';
import { useScrollLock } from '../lib/useScrollLock';
import { Icon, ICON } from './icons';
import { LoadFailed } from './LoadFailed';
import { usePreferences } from './PreferencesProvider';
import { SkeletonList } from './Skeleton';
import styles from './PolicyDialog.module.css';

const DOC = 'M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6';

/**
 * Terms & Conditions / Privacy Policy reader (locked dialog). Escape, Back or "Close" closes it. Opened from registration it
 * also has the locked "I agree" button, which ticks that box (`onAgree`).
 */
export function PolicyDialog({
  kind,
  source: { policy, failed, load },
  onClose,
  onAgree,
}: {
  kind: 'terms' | 'privacy';
  source: PolicySource;
  onClose: () => void;
  onAgree?: () => void;
}) {
  const { messages } = usePreferences();
  const t = messages.login;
  const title = kind === 'terms' ? t.termsTitle : t.privTitle;
  const closeRef = useRef<HTMLButtonElement>(null);
  useScrollLock();
  useBackCloses(true, onClose);

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      opener?.focus();
    };
  }, [onClose]);

  return (
    <div className={styles.backdrop}>
      <section role="dialog" aria-modal="true" aria-label={title} className={styles.dialog}>
        <div className={styles.head}>
          <span className={styles.icon}>
            <Icon path={DOC} size={22} />
          </span>
          <div className={styles.titles}>
            <h2 className={styles.title}>{title}</h2>
            <p className={styles.version}>{policy ? policyVersionText(messages, policy) : '\u00a0'}</p>
          </div>
          <button ref={closeRef} type="button" className={styles.x} aria-label={t.pClose} onClick={onClose}>
            <Icon path={ICON.close} size={20} strokeWidth={2.2} />
          </button>
        </div>
        <div className={styles.body}>
          {failed ? <LoadFailed onRetry={() => void load()} /> : null}
          {policy || failed ? null : <SkeletonList rows={4} label={messages.common.loading} />}
          {policy?.[kind].map(({ heading, points }, i) => (
            <div key={i} className={styles.section}>
              <h3>{`${i + 1}. ${heading}`}</h3>
              <ul>
                {points.map((point, n) => (
                  <li key={n}>{point}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className={styles.foot}>
          <button type="button" className={styles.close} onClick={onClose}>
            {t.pClose}
          </button>
          {onAgree ? (
            <button type="button" className={styles.agree} disabled={!policy} onClick={onAgree}>
              {messages.register.pAgree}
            </button>
          ) : null}
        </div>
      </section>
    </div>
  );
}
