'use client';

import type { FeatureRole } from '@aangan/validation';
import type { ReactNode } from 'react';
import { SkeletonList } from '../../../components/Skeleton';
import { Badge } from '../../../components/Chip';
import { Icon } from '../../../components/icons';
import { useMessages } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import { BILL } from '../../../lib/page-icons';
import { Nothing, TICK, useControlTable } from '../_admin/ControlTable';
import property from '../_property/Property.module.css';
import { PlanHas, PlanNow, useMyPlan, Waiting } from '../_plan/PlanNow';
import { PayWaits, PlanShop, usePayNow } from '../_plan/PlanShop';
import { useMember } from '../member-context';
import { LOCK, PlanContent } from '../StateScreen';
import styles from './Help.module.css';

/** The plan of a customer (Common p3): what is free, how much of it is used, and the plans to choose from (Phase 11.4). */
export function MyPlan() {
  const { role, team } = useMember();
  return role === 'CUSTOMER' ? <CustomerPlan /> : role === 'BROKER' || role === 'DEVELOPER' || role === 'VENDOR' || (role === 'BUILDER' && !team) ? <BusinessPlan /> : team ? <TeamPlan /> : <PlanContent />;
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

/** "Plan aur billing" of a broker (P4 Baaki, V3-11, V5-22; Phase 5.9), of the owner of a builder's company (P2; Phase 6.9), of a developer (P3; Phase 7.9) and of a vendor (P6; Phase 8.7): what he has now, the plans to choose from (Phase 11.4) and his bills. */
function BusinessPlan() {
  const { brokerPlan, builderPlan, developerPlan, vendorPlan, help } = useMessages();
  const { demo, status, role } = useMember();
  const view = useMyPlan();
  const now = usePayNow();
  const wide = useControlTable();
  const t = { ...brokerPlan, ...(role === 'BUILDER' && builderPlan), ...(role === 'DEVELOPER' && developerPlan), ...(role === 'VENDOR' && vendorPlan) };
  const trial = status === 'DEMO';
  // Paid places of a vendor come later in Part 11: shut for everybody until then.
  const shut = trial || role === 'VENDOR';
  const plan = view?.plan ? (
    <PlanNow role={role as FeatureRole} view={view} />
  ) : (
    <section className={`${property.card} ${property.part}`}>
      <div className={styles.planTop}>
        <h2 className={property.partTitle}>{help.planPage.now}</h2>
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
  );
  const has = view?.features ? (
    <PlanHas role={role as FeatureRole} features={view.features} />
  ) : (
    <section className={`${property.card} ${property.part}`}>
      <h3 className={property.partTitle}>{t.open}</h3>
      <ul className={styles.opens}>
        {t.opens.map((name) => (
          <li key={name}>
            <Icon path={TICK} size={18} strokeWidth={2.6} />
            {name}
          </li>
        ))}
        <li data-part={shut ? '' : undefined}>
          <Icon path={shut ? LOCK : TICK} size={18} strokeWidth={shut ? 2 : 2.6} />
          {trial ? t.glimpse : t.full}
        </li>
      </ul>
    </section>
  );
  return (
    <PlanFrame
      wide={wide}
      top={
        <>
          <PayWaits now={now} view={view} />
          <Waiting n={view?.waiting ?? 0} />
        </>
      }
      plan={plan}
      has={has}
      shop={view ? <PlanShop role={role as FeatureRole} view={view} now={now} /> : null}
      bills={
        now?.waiting ? null : (
          <section className={`${property.card} ${property.part}`}>
            <h3 className={property.partTitle}>{t.bills}</h3>
            <Nothing icon={BILL} title={t.noBills} sub={t.noBillsSub} />
          </section>
        )
      }
    />
  );
}

/** On a computer what he has stands beside what is in it, then the plans; on a phone the plans come right after his plan. */
function PlanFrame({ wide, top, plan, has, shop, bills }: { wide: boolean; top: ReactNode; plan: ReactNode; has: ReactNode; shop: ReactNode; bills?: ReactNode }) {
  return (
    <div className={styles.page}>
      {top}
      {wide ? (
        <>
          <div className={styles.two}>
            {plan}
            {has}
          </div>
          {shop}
        </>
      ) : (
        <>
          {plan}
          {shop}
          {has}
        </>
      )}
      {bills}
    </div>
  );
}

function CustomerPlan() {
  const { help, common } = useMessages();
  const t = help.planPage;
  const view = useMyPlan();
  const now = usePayNow();
  const wide = useControlTable();
  const [places] = view?.numbers ?? [];
  const full = places && places.most !== null && (places.used ?? 0) >= places.most;
  if (!view) return <SkeletonList rows={4} label={common.loading} />;
  return (
    <PlanFrame
      wide={wide}
      top={<PayWaits now={now} view={view} />}
      plan={<PlanNow role="CUSTOMER" view={view} note={view.free ? (full ? `${t.full} ${t.usedSub}` : t.usedSub) : undefined} />}
      has={view.features ? <PlanHas role="CUSTOMER" features={view.features} /> : null}
      shop={<PlanShop role="CUSTOMER" view={view} now={now} />}
    />
  );
}
