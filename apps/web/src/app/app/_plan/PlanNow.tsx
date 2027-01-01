'use client';

import type { FeatureKey, FeatureRole } from '@aangan/validation';
import { useCallback, useState } from 'react';
import { Badge } from '../../../components/Chip';
import { usePreferences } from '../../../components/PreferencesProvider';
import { Icon } from '../../../components/icons';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { dateText } from '../../../lib/date';
import { numberText } from '../../../lib/money';
import { useRefresh } from '../_admin/useRefresh';
import { LOCK } from '../_diary/DiaryFrame';
import property from '../_property/Property.module.css';
import styles from './Plan.module.css';
import { PlanFeatures } from './PlanFeatures';
import { mostText, type MyPlanView, nextFirst, numberLabel, type PlanChoice } from './plan-types';

/** GET /my-plan: which plan the member has and how much of it is used. */
export function useMyPlan(on = true): MyPlanView | null {
  const [plan, setPlan] = useState<MyPlanView | null>(null);
  const load = useCallback(async () => {
    if (!on) return;
    const res = await api<MyPlanView>('/my-plan');
    if (res.ok) setPlan(res.data);
  }, [on]);
  useRefresh(load);
  return plan;
}

/** GET /my-plan/choices: the plans of his role that can be chosen now. */
export function useChoices(): PlanChoice[] {
  const [choices, setChoices] = useState<PlanChoice[]>([]);
  const load = useCallback(async () => {
    const res = await api<PlanChoice[]>('/my-plan/choices');
    if (res.ok) setChoices(res.data);
  }, []);
  useRefresh(load);
  return choices;
}
/** "Normal, Premium": the plans that have it. */
export const plansWith = (choices: PlanChoice[], key: FeatureKey, locale: keyof PlanChoice['name']): string => choices.flatMap(({ features, name }) => (features.includes(key) ? [name[locale]] : [])).join(', ');

/** "What is in it": the features of his plan, and where the others are. */
export function PlanHas({ role, features }: { role: FeatureRole; features: readonly FeatureKey[] }) {
  const { messages, locale } = usePreferences();
  const t = messages.plans;
  const choices = useChoices();
  return (
    <section className={`${property.card} ${property.part}`}>
      <h2 className={property.partTitle}>{t.has}</h2>
      <PlanFeatures
        role={role}
        features={features}
        where={(key) => {
          const names = plansWith(choices, key, locale);
          return names ? fill(t.mine.inPlan, { p: names }) : null;
        }}
      />
      <p className={property.nowText}>{fill(t.always, { l: t.alwaysIn[role] })}</p>
    </section>
  );
}

/** "Your plan now": its name and last day, and a line for each number with how much of it is used. */
export function PlanNow({ role, view, note }: { role: FeatureRole; view: MyPlanView; note?: string }) {
  const { messages, locale } = usePreferences();
  const { plans: t, brokerPlan } = messages;
  const { plan, free, numbers } = view;
  const name = plan?.name ?? free;
  return (
    <section className={`${property.card} ${property.part}`} aria-label={t.mine.now}>
      <div className={styles.planTop}>
        <h2 className={property.partTitle}>{t.mine.now}</h2>
        {plan ? <Badge tone={plan.provisional ? 'warn' : 'ok'}>{plan.provisional ? messages.pay.chip : brokerPlan.active}</Badge> : null}
      </div>
      <p className={styles.price}>
        <b>{name?.[locale]}</b> <span>{plan ? fill(t.mine.until, { d: dateText(plan.until) }) : t.noEnd}</span>
      </p>
      {view.next ? <p className={property.nowText}>{fill(t.mine.next, { p: view.next.name[locale], d: dateText(view.next.until) })}</p> : null}
      {!plan && free && view.last ? <p className={property.nowText}>{fill(t.mine.last, { p: view.last.name[locale], d: dateText(view.last.until) })}</p> : null}
      {plan?.provisional ? <p className={property.nowText}>{t.mine.waits}</p> : null}
      <ul className={styles.used}>
        {numbers.map(({ what, most, used }) => (
          <li key={what}>
            <div className={styles.usedLine}>
              <span>{numberLabel(t, role, what)}</span>
              <b>{used === null || most === null ? (most === null ? t.none : fill(t.mine.upTo, { n: mostText(t, most) })) : fill(t.mine.used, { a: numberText(used), b: numberText(most) })}</b>
            </div>
            {used !== null && most !== null ? (
              <div className={styles.track} data-full={used >= most ? '' : undefined} aria-hidden="true">
                <span style={{ width: `${Math.min(100, (used / most) * 100)}%` }} />
              </div>
            ) : null}
          </li>
        ))}
      </ul>
      {note ? <p className={property.nowText}>{note}</p> : null}
    </section>
  );
}

/** Customers who asked over the number of the plan: safe, and when they open. */
export function Waiting({ n }: { n: number }) {
  const t = usePreferences().messages.plans.mine;
  if (n === 0) return null;
  return (
    <div className={styles.held} role="note">
      <Icon path={LOCK} size={20} strokeWidth={2} />
      <div>
        <b>{fill(t.waiting, { n })}</b>
        <p>{fill(t.waitingSub, { d: nextFirst() })}</p>
      </div>
    </div>
  );
}
