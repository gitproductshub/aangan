'use client';

import { Badge } from '../../../components/Chip';
import { useMessages } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import property from '../_property/Property.module.css';
import { isFull } from '../_property/property-types';
import { useMySummary } from '../_property/StillThere';
import { useMember } from '../member-context';
import { PlanContent } from '../StateScreen';
import { AskAangan } from './AskAangan';
import styles from './Help.module.css';

/** The plan of a customer (Common p3): what is free and how much of it is used. Paid plans come with the payments (Part 11). */
export function MyPlan() {
  return useMember().role === 'CUSTOMER' ? <CustomerPlan /> : <PlanContent />;
}
function CustomerPlan() {
  const t = useMessages().help.planPage;
  const { summary } = useMySummary();
  const most = summary?.most ?? null;
  return (
    <div className={styles.two}>
      <section className={`${property.card} ${property.part}`}>
        <div className={styles.planTop}>
          <h2 className={property.partTitle}>{t.now}</h2>
          <Badge tone="ok">{t.free}</Badge>
        </div>
        {summary && most !== null ? (
          <>
            <p className={styles.big}>{fill(t.used, { a: summary.used, b: most })}</p>
            <div className={styles.track} aria-hidden="true">
              <span style={{ width: `${Math.min(100, (summary.used / Math.max(1, most)) * 100)}%` }} />
            </div>
          </>
        ) : null}
        <p className={property.nowText}>{isFull(summary) ? `${t.full} ${t.usedSub}` : t.usedSub}</p>
      </section>
      <AskAangan title={t.soon} sub={t.soonSub} />
    </div>
  );
}
