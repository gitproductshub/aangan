'use client';

import { Badge } from '../../../components/Chip';
import { Icon } from '../../../components/icons';
import { useMessages } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import { Nothing, TICK } from '../_admin/ControlTable';
import property from '../_property/Property.module.css';
import { isFull } from '../_property/property-types';
import { useMySummary } from '../_property/StillThere';
import { useMember } from '../member-context';
import { LOCK, PlanContent } from '../StateScreen';
import { AskAangan } from './AskAangan';
import styles from './Help.module.css';

/** A bill with its torn end. */
export const BILL = 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6';

/** The plan of a customer (Common p3): what is free and how much of it is used. Paid plans come with the payments (Part 11). */
export function MyPlan() {
  const { role, team } = useMember();
  return role === 'CUSTOMER' ? <CustomerPlan /> : role === 'BROKER' || role === 'DEVELOPER' || (role === 'BUILDER' && !team) ? <BusinessPlan /> : team ? <TeamPlan /> : <PlanContent />;
}

/** Somebody of a builder's team: the plan is that of the company (Phase 6.9). */
function TeamPlan() {
  const t = useMessages().builderPlan;
  return (
    <section className={`${property.card} ${property.part}`}>
      <Nothing icon={BILL} title={t.teamTitle} sub={t.teamSub} />
    </section>
  );
}

/** "Plan aur billing" of a broker (P4 Baaki, V3-11, V5-22; Phase 5.9) and of the owner of a builder's company (P2; Phase 6.9) and of a developer (P3; Phase 7.9): the free days, what is open in them, and his bills. Choosing and paying comes with the payments (Part 11). */
function BusinessPlan() {
  const { brokerPlan, builderPlan, developerPlan } = useMessages();
  const { demo, status, role } = useMember();
  const t = { ...brokerPlan, ...(role === 'BUILDER' && builderPlan), ...(role === 'DEVELOPER' && developerPlan) };
  const trial = status === 'DEMO';
  return (
    <div className={styles.two}>
      <div className={styles.column}>
        <section className={`${property.card} ${property.part}`}>
          <div className={styles.planTop}>
            <h2 className={property.partTitle}>{useMessages().help.planPage.now}</h2>
            <Badge tone={trial ? 'warn' : 'ok'}>{trial ? t.demo : t.active}</Badge>
          </div>
          {trial && demo ? (
            <>
              <p className={styles.big}>
                {demo.daysLeft === 1 ? t.leftOne : fill(t.left, { n: demo.daysLeft })} <small className={styles.ofDays}>{fill(t.of, { n: demo.totalDays })}</small>
              </p>
              <div className={styles.track} aria-hidden="true">
                <span style={{ width: `${Math.min(100, (demo.daysLeft / Math.max(1, demo.totalDays)) * 100)}%` }} />
              </div>
            </>
          ) : null}
          <p className={property.nowText}>{trial ? t.after : t.activeSub}</p>
        </section>
        <section className={`${property.card} ${property.part}`}>
          <h3 className={property.partTitle}>{t.open}</h3>
          <ul className={styles.opens}>
            {t.opens.map((name) => (
              <li key={name}>
                <Icon path={TICK} size={18} strokeWidth={2.6} />
                {name}
              </li>
            ))}
            {role === 'DEVELOPER' ? null : (
              <li data-part={trial ? '' : undefined}>
                <Icon path={trial ? LOCK : TICK} size={18} strokeWidth={trial ? 2 : 2.6} />
                {trial ? t.glimpse : t.full}
              </li>
            )}
          </ul>
        </section>
      </div>
      <div className={styles.column}>
        <AskAangan title={t.soon} sub={t.soonSub} />
        <section className={`${property.card} ${property.part}`}>
          <h3 className={property.partTitle}>{t.bills}</h3>
          <Nothing icon={BILL} title={t.noBills} sub={t.noBillsSub} />
        </section>
      </div>
    </div>
  );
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
