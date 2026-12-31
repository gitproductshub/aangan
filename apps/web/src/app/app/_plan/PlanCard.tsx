import { type FeatureRole, PLAN_NUMBERS, type PlanTerms } from '@aangan/validation';
import type { ReactNode } from 'react';
import { usePreferences } from '../../../components/PreferencesProvider';
import { daysOfPlan, mostText, numberLabel, priceOfPlan } from './plan-types';
import styles from './Plan.module.css';
import { PlanFeatures } from './PlanFeatures';

/** One plan as a member sees it: name, price, how long, how much and what is in it. `top`: a mark beside the name; `children`: what can be done with it. */
export function PlanCard({ role, plan, top, children }: { role: FeatureRole; plan: PlanTerms; top?: ReactNode; children?: ReactNode }) {
  const { messages, locale } = usePreferences();
  const t = messages.plans;
  return (
    <article className={styles.plan} aria-label={plan.name[locale]}>
      <div className={styles.planTop}>
        <h3>{plan.name[locale] || '–'}</h3>
        {top}
      </div>
      <p className={styles.price}>
        <b>{priceOfPlan(t, plan)}</b> <span>{daysOfPlan(t, plan)}</span>
      </p>
      <dl className={styles.facts}>
        {PLAN_NUMBERS[role].map((what) => (
          <div key={what}>
            <dt>{numberLabel(t, role, what)}</dt>
            <dd>{mostText(t, plan.limits[what])}</dd>
          </div>
        ))}
      </dl>
      <PlanFeatures role={role} features={plan.features} />
      {children}
    </article>
  );
}
