'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { CityCell } from './ControlTable';
import styles from './Dashboard.module.css';
import type { MemberRole } from './member-types';
import { ARROW } from './MembersTop';

/** One white card of the dashboard. A later Part adds its own card the same way (DECISIONS.md, "Dashboard: later cards"). */
export function DashCard({ title, sub, side, third, children }: { title?: ReactNode; sub?: ReactNode; side?: ReactNode; third?: boolean; children: ReactNode }) {
  return (
    <section className={third ? `${styles.card} ${styles.third}` : styles.card}>
      {title ? (
        <div className={styles.head}>
          <div className={styles.titles}>
            <h2 className={styles.title}>{title}</h2>
            {sub ? <p className={styles.sub}>{sub}</p> : null}
          </div>
          {side}
        </div>
      ) : null}
      {children}
    </section>
  );
}

/** "View all >" in the head of a card on a computer. */
export function ViewAll({ href, text, label }: { href: string; text: string; label?: string }) {
  return (
    <Link href={href} prefetch={false} className={styles.viewAll} aria-label={label}>
      {text}
      <Icon path={ICON.chevronRight} size={14} strokeWidth={2.4} />
    </Link>
  );
}

/** The wide button at the end of a card on a phone. */
export function FootLink({ href, text }: { href: string; text: string }) {
  return (
    <Link href={href} prefetch={false} className={styles.footLink}>
      {text}
      <Icon path={ARROW} size={16} />
    </Link>
  );
}

/** Role and city under a name on a phone, always two things. */
export function Where({ role, city }: { role: MemberRole; city: string | null }) {
  const { messages } = usePreferences();
  return (
    <span className={styles.where}>
      <span className={styles.role}>{messages.panel.role[role]}</span>
      {city ? <CityCell city={city} /> : null}
    </span>
  );
}

/** Small tabs of a card: "Role / City / Demo". `count` stands behind the name. */
export function Seg<T extends string>({ label, options, value, onChange, full }: { label: string; options: { value: T; label: string; count?: number }[]; value: T; onChange: (value: T) => void; full?: boolean }) {
  return (
    <div role="group" aria-label={label} className={full ? `${styles.seg} ${styles.segFull}` : styles.seg}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
          {o.count === undefined ? null : <span className={styles.segCount}>{o.count}</span>}
        </button>
      ))}
    </div>
  );
}
