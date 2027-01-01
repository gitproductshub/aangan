'use client';

import type { FeatureRole, PlanTier } from '@aangan/validation';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useState } from 'react';
import { Button } from '../../../components/Button';
import { Badge } from '../../../components/Chip';
import { Icon } from '../../../components/icons';
import { OneLine } from '../../../components/OneLine';
import { OptionGroup } from '../../../components/OptionGroup';
import { usePreferences } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { dateText } from '../../../lib/date';
import { useControlTable } from '../_admin/ControlTable';
import { useRefresh } from '../_admin/useRefresh';
import { AskAangan } from '../_help/AskAangan';
import property from '../_property/Property.module.css';
import { momentText, type PayNow, payWrong } from './pay-types';
import styles from './Pay.module.css';
import { PlanCard } from './PlanCard';
import { useChoices } from './PlanNow';
import type { MyPlanView, PlanChoice } from './plan-types';

const CLOCK = 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M12 7v5l3 3';

/** GET /my-bills/now: can he pay, and is a payment looked at. */
export function usePayNow(): PayNow | null {
  const [now, setNow] = useState<PayNow | null>(null);
  const load = useCallback(async () => {
    const res = await api<PayNow>('/my-bills/now');
    if (res.ok) setNow(res.data);
  }, []);
  useRefresh(load);
  return now;
}

/** One of his payments is looked at: how long the plan runs until then. */
export function PayWaits({ now, view }: { now: PayNow | null; view: MyPlanView | null }) {
  const { messages, locale } = usePreferences();
  const t = messages.pay;
  const bill = now?.waiting;
  if (!bill) return null;
  const p = bill.name[locale];
  return (
    <section className={styles.waits} aria-label={t.waitTitle}>
      <Icon path={CLOCK} size={22} strokeWidth={1.9} />
      <div>
        <b>{t.waitTitle}</b>
        <p>{view?.plan?.provisional && bill.until ? fill(t.waitRuns, { p, t: momentText(bill.until), n: bill.days ?? '' }) : fill(t.waitLater, { p })}</p>
      </div>
      <Link href={`/app/plan/${bill.id}`}>{t.see}</Link>
    </section>
  );
}

/** The plans of his role: beside each other on a computer, one at a time on a phone, each with its button (P1 Plan, V5-18; Phase 11.4). */
export function PlanShop({ role, view, now }: { role: FeatureRole; view: MyPlanView; now: PayNow | null }) {
  const { messages, locale } = usePreferences();
  const t = messages.pay;
  const wide = useControlTable();
  const router = useRouter();
  const choices = useChoices();
  const mine = view.plan?.tier ?? (view.free ? 'BASIC' : null);
  const [picked, setPicked] = useState<PlanTier | null>(null);
  const [busy, setBusy] = useState<PlanTier | null>(null);
  const [wrong, setWrong] = useState<string | null>(null);
  if (!now) return null;
  const soon = now.open ? null : <AskAangan title={t.soon} sub={t.soonSub} />;
  if (choices.length === 0) return soon;
  const choose = async (tier: PlanTier) => {
    setBusy(tier);
    setWrong(null);
    const res = await api<{ id: string }>('/my-bills', { method: 'POST', body: { tier } });
    if (res.ok) return router.push(`/app/plan/${res.data.id}`);
    setBusy(null);
    setWrong(payWrong(t, res.error.code));
  };
  const card = (plan: PlanChoice) => {
    const his = plan.tier === mine;
    const words = his ? t.renew : view.plan && !plan.starts ? t.upgrade : t.take;
    const can = now.open && !now.waiting && plan.price > 0;
    return (
      <PlanCard key={plan.tier} role={role} plan={plan} top={his ? <Badge tone="ok">{t.yours}</Badge> : null}>
        {can ? (
          <Button fullWidth size="md" variant={his ? 'outline' : 'primary'} disabled={busy !== null} aria-busy={busy === plan.tier} aria-label={`${words}: ${plan.name[locale]}`} onClick={() => void choose(plan.tier)}>
            {words}
          </Button>
        ) : null}
        {can && view.plan ? <p className={styles.when}>{plan.starts ? fill(t.fromDay, { d: dateText(plan.starts) }) : fill(t.fromNow, { p: view.plan.name[locale] })}</p> : null}
      </PlanCard>
    );
  };
  // The first one he could take: over the one he has.
  const first = choices[Math.min(choices.length - 1, choices.findIndex((c) => c.tier === mine) + 1)]!;
  const shown = choices.find((c) => c.tier === picked) ?? first;
  return (
    <section className={styles.shop} aria-label={t.choose}>
      <div>
        <h2 className={property.partTitle}>{t.choose}</h2>
        <p className={property.nowText}>{t.chooseSub}</p>
      </div>
      {soon}
      {wrong ? <OneLine className={styles.wrong}>{wrong}</OneLine> : null}
      {wide ? (
        <div className={styles.three}>{choices.map(card)}</div>
      ) : (
        <>
          <OptionGroup look="tabs" label={messages.plans.which} value={shown.tier} onChange={setPicked} options={choices.map((c) => ({ value: c.tier, label: c.name[locale] }))} />
          {card(shown)}
        </>
      )}
    </section>
  );
}
