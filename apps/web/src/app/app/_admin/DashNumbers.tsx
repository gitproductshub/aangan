'use client';

import Link from 'next/link';
import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import { type DashboardData, percent } from './dashboard-types';
import styles from './Dashboard.module.css';
import { TICK } from './ControlTable';
import { HOURGLASS } from './DemoMembers';
import { PERSON, STOP } from './MembersTop';

/** The number cards: how many, and one line that says how it goes. Every card opens Members with its own filter. */
export function DashNumbers({ data: d }: { data: DashboardData | null }) {
  const { messages } = usePreferences();
  const t = messages.dash;
  const a = messages.admin;
  const share = (n: number) => fill(a.ofTotal, { n: percent(n, d?.total ?? 0) });
  const cards = [
    { key: 'all=1', tone: styles.teal, icon: PERSON, label: a.total, value: d?.total, sub: d ? fill(a.newWeek, { n: d.newThisWeek }) : '', subTone: styles.good },
    { key: 'status=ACTIVE', tone: styles.green, icon: TICK, label: t.active, value: d?.active, sub: d ? share(d.active) : '' },
    { key: 'status=DEMO', tone: styles.teal, icon: HOURGLASS, label: t.demoRunning, value: d?.demo.running, sub: d ? (d.demo.ending === 1 ? t.endSoonOne : fill(t.endSoon, { n: d.demo.ending })) : '', subTone: d?.demo.ending ? styles.soon : undefined },
    { key: 'status=HELD', tone: styles.red, icon: STOP, label: a.held, value: d?.held, sub: d ? share(d.held) : '' },
  ];
  return (
    <div className={styles.numbers}>
      {cards.map((c) => (
        <Link key={c.key} href={`/app/members?${c.key}`} prefetch={false} className={styles.number}>
          <span className={`${styles.tile} ${c.tone}`}>
            <Icon path={c.icon} size={20} />
          </span>
          <span className={styles.numberText}>
            <span className={styles.numberLabel}>{c.label}</span>
            <span className={styles.numberValue}>{c.value ?? '–'}</span>
            <span className={`${styles.numberSub} ${c.subTone ?? ''}`}>{c.sub}</span>
          </span>
          <span className={styles.round}>
            <Icon path={ICON.chevronRight} size={15} strokeWidth={2.2} />
          </span>
        </Link>
      ))}
    </div>
  );
}
