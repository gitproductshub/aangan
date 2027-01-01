'use client';

import { type FeatureRole, PLAN_FEATURES, PLAN_NUMBERS, PLAN_ROLES, PLAN_TIERS, type PlanTier } from '@aangan/validation';
import Link from 'next/link';
import { useCallback, useState } from 'react';
import { Badge, Chip } from '../../../components/Chip';
import { Icon } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { OptionGroup } from '../../../components/OptionGroup';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { useTabInAddress } from '../../../lib/useTabInAddress';
import { PlanCard } from '../_plan/PlanCard';
import styles from '../_plan/Plan.module.css';
import { daysOfPlan, mostText, numberLabel, type Plan, priceOfPlan, type RolePlans } from '../_plan/plan-types';
import { LOCK } from '../_diary/DiaryFrame';
import { ControlCard, ControlTabs, TICK, useControlTable } from './ControlTable';
import payment from './Payment.module.css';
import type { PaymentSettings } from './payment-types';
import { PlacePrices } from './PlacePrices';
import { useRefresh } from './useRefresh';

/** GET /admin/plans: how the plans are, and how Aangan came. */
export interface AllPlans {
  plans: RolePlans;
  defaults: RolePlans;
}
export function usePlans(): { all: AllPlans | null; failed: boolean; load: () => Promise<void> } {
  const [all, setAll] = useState<AllPlans | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    const res = await api<AllPlans>('/admin/plans');
    setFailed(!res.ok);
    if (res.ok) setAll(res.data);
  }, []);
  useRefresh(load);
  return { all, failed, load };
}
const planPath = ({ role, tier }: Pick<Plan, 'role' | 'tier'>): string => `/app/settings/plans/${role.toLowerCase()}/${tier.toLowerCase()}`;

/** Members can look at the plans, but not pay: the sample UPI ID still stands there (DECISIONS.md "Part 11 Payment", rule 10). */
function SampleStrip() {
  const t = usePreferences().messages.paySet;
  const [sample, setSample] = useState(false);
  const load = useCallback(async () => {
    const res = await api<PaymentSettings>('/admin/payment');
    if (res.ok) setSample(res.data.sample);
  }, []);
  useRefresh(load);
  if (!sample) return null;
  return (
    <div className={`${payment.sample} ${styles.sample}`} role="note">
      <div>
        <b>{t.sampleTitle}</b>
        {t.sampleLine}
      </div>
      <Link href="/app/settings/payment" className={styles.change}>
        {t.title}
      </Link>
    </div>
  );
}

/** The last tab: what members pay for besides a plan (Phase 11.9). */
const PLACES = 'PLACES';
const WHOSE_WORDS: Partial<Record<FeatureRole | typeof PLACES, string>> = { BROKER: 'broker', BUILDER: 'builder', DEVELOPER: 'developer', VENDOR: 'vendor', PLACES: 'places' };
const TIER_WORDS: Partial<Record<PlanTier, string>> = { NORMAL: 'normal', PREMIUM: 'premium' };

/** Aangan control > Plans (P1 "Subscription aur Payment"; Phase 11.1): the three plans of a role side by side on a computer, one card at a time on a phone. */
export function PlansScreen() {
  const { messages, locale } = usePreferences();
  const t = messages.plans;
  const wide = useControlTable();
  const [whose, setWhose] = useTabInAddress<FeatureRole | typeof PLACES>('of', 'CUSTOMER', WHOSE_WORDS);
  const [tier, setTier] = useTabInAddress<PlanTier>('plan', 'BASIC', TIER_WORDS);
  const { all, failed, load } = usePlans();
  if (!all) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={5} label={messages.common.loading} />;
  const state = ({ on }: Plan) => <Badge tone={on ? 'ok' : 'off'}>{on ? t.on : t.off}</Badge>;

  const choices = [...PLAN_ROLES.map((value) => ({ value, label: messages.panel.role[value] })), { value: PLACES, label: messages.promote.admin.tab } as const];
  const tabs = <ControlTabs label={t.whose} value={whose} onChange={setWhose} options={choices} />;
  const chips = (
    <div role="group" aria-label={t.whose} className={styles.roles}>
      {choices.map(({ value, label }) => (
        <Chip key={value} selected={whose === value} onClick={() => setWhose(value)}>
          {label}
        </Chip>
      ))}
    </div>
  );
  if (whose === PLACES) {
    return (
      <div className={styles.page}>
        <SampleStrip />
        <PlacePrices tabs={wide ? tabs : chips} />
      </div>
    );
  }
  const role = whose;
  const plans = PLAN_TIERS.map((one) => all.plans[role][one]);
  if (wide) {
    return (
      <div className={styles.page}>
        <SampleStrip />
        <ControlCard head={tabs}>
          <table className={styles.compare}>
            <thead>
              <tr>
                <td style={{ borderLeft: 0 }} />
                {plans.map((plan) => (
                  <th key={plan.tier} scope="col">
                    <div className={styles.head}>
                      <b>{plan.name[locale]}</b>
                      <Link href={planPath(plan)} className={styles.change} aria-label={`${t.changeOne}: ${plan.name[locale]}`}>
                        {t.change}
                      </Link>
                    </div>
                    <p className={styles.price}>
                      <b>{priceOfPlan(t, plan)}</b> <span>{daysOfPlan(t, plan)}</span>
                    </p>
                    {state(plan)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {PLAN_NUMBERS[role].map((what) => (
                <tr key={what}>
                  <th scope="row">{numberLabel(t, role, what)}</th>
                  {plans.map((plan) => (
                    <td key={plan.tier} className={plan.limits[what] === null ? styles.none : undefined}>
                      {mostText(t, plan.limits[what])}
                    </td>
                  ))}
                </tr>
              ))}
              {PLAN_FEATURES[role].map((key) => (
                <tr key={key}>
                  <th scope="row">{messages.switches.names[key]}</th>
                  {plans.map((plan) => {
                    const has = plan.features.includes(key);
                    return (
                      <td key={plan.tier} className={has ? styles.none : styles.not}>
                        <span role="img" aria-label={has ? t.in : t.notIn}>
                          <Icon path={has ? TICK : LOCK} size={has ? 18 : 16} strokeWidth={has ? 2.8 : 2} />
                        </span>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <p className={styles.foot}>
            {fill(t.always, { l: t.alwaysIn[role] })} {t.foot}
          </p>
        </ControlCard>
      </div>
    );
  }
  const plan = all.plans[role][tier];
  return (
    <div className={styles.page}>
      <SampleStrip />
      {chips}
      <OptionGroup label={t.which} look="tabs" value={tier} onChange={setTier} options={plans.map((one) => ({ value: one.tier, label: one.name[locale] }))} />
      <PlanCard role={role} plan={plan} top={state(plan)}>
        <Link href={planPath(plan)} className={`${styles.change} ${styles.wideChange}`}>
          {t.changeOne}
        </Link>
      </PlanCard>
      <p className={styles.quiet}>{fill(t.always, { l: t.alwaysIn[role] })}</p>
      <p className={styles.quiet}>{t.foot}</p>
    </div>
  );
}
