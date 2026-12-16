'use client';

import { useEffect, useRef } from 'react';
import type { PolicySection } from '../i18n/policy';
import { Icon, ICON } from './icons';
import { usePreferences } from './PreferencesProvider';
import styles from './PolicyDialog.module.css';

const DOC = 'M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6';

/**
 * Terms & Conditions / Privacy Policy reader (locked dialog). Escape or "Close" closes it. Opened from registration it
 * also has the locked "I agree" button, which ticks that box (`onAgree`).
 */
export function PolicyDialog({
  title,
  sections,
  onClose,
  onAgree,
}: {
  title: string;
  sections: readonly PolicySection[];
  onClose: () => void;
  onAgree?: () => void;
}) {
  const { messages } = usePreferences();
  const t = messages.login;
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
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
            <p className={styles.version}>{t.pVer}</p>
          </div>
          <button ref={closeRef} type="button" className={styles.x} aria-label={t.pClose} onClick={onClose}>
            <Icon path={ICON.close} size={20} strokeWidth={2.2} />
          </button>
        </div>
        <div className={styles.body}>
          {sections.map(([heading, points], i) => (
            <div key={heading} className={styles.section}>
              <h3>{`${i + 1}. ${heading}`}</h3>
              <ul>
                {points.map((point) => (
                  <li key={point}>{point}</li>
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
            <button type="button" className={styles.agree} onClick={onAgree}>
              {messages.register.pAgree}
            </button>
          ) : null}
        </div>
      </section>
    </div>
  );
}
