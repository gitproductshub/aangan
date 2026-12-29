'use client';

import { type ReactNode, useEffect, useRef } from 'react';
import type { BadgeTone } from '../../../components/Chip';
import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { BAG } from '../../../lib/page-icons';
import type { AccountRole } from '../../../lib/panel-nav';
import { useBackCloses } from '../../../lib/unfinished';
import { useScrollLock } from '../../../lib/useScrollLock';
import { ALERT, PIN } from './MemberRows';
import styles from './Members.module.css';

/** One line of the card: what it is left, its value right. */
export function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className={styles.fact}>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** The coloured state with its dot. */
export interface State {
  tone: BadgeTone;
  text: string;
}
export const StateLine = ({ tone, text }: State) => <span className={`${styles.dot} ${styles[`${tone === 'verified' ? 'ok' : tone}Text`]}`}>{text}</span>;

/**
 * One member, person or thing in the middle of the screen (V5-33; "Aangan control" on a phone, 24/12/2026): who, role and city,
 * why it needs a look, the facts, and the buttons in `children`. X, Escape and Back close it and change nothing.
 */
export function InfoCard({
  mark,
  name,
  under,
  who,
  alerts = [],
  facts,
  text,
  buttons = [],
  children,
  onClose,
}: {
  mark: ReactNode;
  name: string;
  /** Under the name: the state, or what kind of thing it is. */
  under: ReactNode;
  who?: { role: AccountRole; city: string | null };
  alerts?: string[];
  facts: ReactNode;
  /** Longer words between the facts and the buttons. */
  text?: ReactNode;
  /** One = as wide as the card, two = side by side. */
  buttons?: ReactNode[];
  children?: ReactNode;
  onClose: () => void;
}) {
  const { messages } = usePreferences();
  const box = useRef<HTMLElement>(null);
  useScrollLock();
  useBackCloses(true, onClose);
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      opener?.focus();
    };
    // Once per opening; onClose only writes state.
  }, []);
  return (
    <div className={styles.backdrop}>
      <section ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={name} className={styles.dialog}>
        <button type="button" className={styles.close} aria-label={messages.common.close} onClick={onClose}>
          <Icon path={ICON.close} size={20} strokeWidth={2.2} />
        </button>
        <div className={styles.dHead}>
          <span className={`${styles.avatar} ${styles.big}`} aria-hidden="true">
            {mark}
          </span>
          <div className={styles.whoText}>
            <h2 className={styles.dName}>{name}</h2>
            {under}
          </div>
        </div>
        {who ? (
          <div className={styles.pair}>
            {[
              { icon: BAG, label: messages.admin.role, value: messages.panel.role[who.role] },
              { icon: PIN, label: messages.admin.city, value: who.city ?? '—' },
            ].map((b) => (
              <div key={b.label} className={styles.box}>
                <Icon path={b.icon} size={20} />
                <div className={styles.whoText}>
                  <p className={styles.boxLabel}>{b.label}</p>
                  <p className={styles.boxValue}>{b.value}</p>
                </div>
              </div>
            ))}
          </div>
        ) : null}
        {alerts.map((text) => (
          <p key={text} className={styles.alert}>
            <Icon path={ALERT} size={20} />
            {text}
          </p>
        ))}
        <dl className={styles.facts}>{facts}</dl>
        {text}
        {buttons.length > 1 ? <div className={styles.pair}>{buttons}</div> : buttons}
        {children}
      </section>
    </div>
  );
}
