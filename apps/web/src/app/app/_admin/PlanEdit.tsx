'use client';

import { type FeatureKey, isFreePlan, LIMITS, PLAN_FEATURES, PLAN_NUMBERS, type PlanField, type PlanNumber, planProblems, TEAM, TEXT_LANGUAGES } from '@aangan/validation';
import { type ReactNode, useId, useState } from 'react';
import { Button } from '../../../components/Button';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { Switch } from '../../../components/Switch';
import { TextField } from '../../../components/TextField';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { rupees } from '../../../lib/money';
import { useUnfinished } from '../../../lib/unfinished';
import { PlanCard } from '../_plan/PlanCard';
import styles from '../_plan/Plan.module.css';
import { mostText, numberLabel, type Plan } from '../_plan/plan-types';
import settings from '../Settings.module.css';
import { usePlans } from './PlansScreen';
import { ReasonDialog } from './ReasonDialog';
import { type ResetLine, ResetToDefault } from './ResetToDefault';
import { TickBox } from './TickBox';

/** One plan of a role is changed (Phase 11.1): its name, its price and days, how much is in it, and whether it can be chosen. */
export function PlanEdit({ role, tier }: Pick<Plan, 'role' | 'tier'>) {
  const { messages } = usePreferences();
  const { all, failed, load } = usePlans();
  if (!all) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={6} label={messages.common.loading} />;
  return <Form now={all.plans[role][tier]} standard={all.defaults[role][tier]} onSaved={() => void load()} />;
}

/** "" = nothing typed yet, which is never right. */
const wholeOf = (text: string): number => (/^\d{1,6}$/.test(text) ? Number(text) : Number.NaN);
const textOf = (n: number): string => (Number.isNaN(n) ? '' : String(n));

function Form({ now, standard, onSaved }: { now: Plan; standard: Plan; onSaved: () => void }) {
  const { messages, locale } = usePreferences();
  const t = messages.plans;
  const toast = useToast();
  const { role, tier } = now;
  const free = isFreePlan(role, tier);
  const [changed, setChanged] = useState<Partial<Plan>>({});
  const [left, setLeft] = useState<PlanField[]>([]);
  const [asking, setAsking] = useState(false);
  const plan: Plan = { ...now, ...changed };
  const change = (next: Partial<Plan>) => setChanged((old) => ({ ...old, ...next }));
  const wrong = planProblems(role, tier, plan);
  const bad = (field: PlanField) => wrong.includes(field) && left.includes(field);
  const leave = (field: PlanField) => () => setLeft((all) => [...all, field]);

  const yes = (on: boolean) => (on ? messages.security.on : messages.security.off);
  const has = ({ features }: Plan, key: FeatureKey) => (features.includes(key) ? t.in : t.notIn);
  const lines = (to: Plan): ResetLine[] =>
    [
      ...TEXT_LANGUAGES.map((lang) => ({ label: `${t.name} (${t.langs[lang]})`, now: now.name[lang], standard: to.name[lang] })),
      { label: t.price, now: rupees(now.price), standard: rupees(to.price) },
      { label: t.days, now: String(now.days), standard: String(to.days) },
      ...PLAN_NUMBERS[role].map((what) => ({ label: numberLabel(t, role, what), now: mostText(t, now.limits[what]), standard: mostText(t, to.limits[what]) })),
      ...PLAN_FEATURES[role].map((key) => ({ label: messages.switches.names[key], now: has(now, key), standard: has(to, key) })),
      { label: t.on, now: yes(now.on), standard: yes(to.on) },
    ].filter((l) => l.now !== l.standard);
  const changes = wrong.length === 0 ? lines(plan) : [];
  const touched = Object.keys(changed).length > 0 && (wrong.length > 0 || changes.length > 0);
  useUnfinished(touched, 'page');
  const send = ({ name, price, days, on, limits, features }: Plan) => (reason: string) => api('/admin/plans', { method: 'POST', body: { role, tier, name, price, days, on, limits, features, reason } });
  const saved = () => {
    setAsking(false);
    setChanged({});
    setLeft([]);
    onSaved();
  };
  const counts = free ? t.askFree : t.askSub;

  return (
    <div className={styles.edit}>
      <div className={styles.cards}>
        <Card title={t.q.name} sub={t.nameSub}>
          <div className={`${styles.fields} ${styles.names}`}>
            {TEXT_LANGUAGES.map((lang) => (
              <TextField
                key={lang}
                star
                label={t.langs[lang]}
                lang={lang}
                value={plan.name[lang]}
                maxLength={LIMITS.planName}
                autoComplete="off"
                error={bad('name') && plan.name[lang].trim() === '' ? t.wrong.name : undefined}
                onChange={(e) => change({ name: { ...plan.name, [lang]: e.target.value } })}
                onBlur={() => {
                  change({ name: { ...plan.name, [lang]: plan.name[lang].trim() } });
                  leave('name')();
                }}
              />
            ))}
          </div>
        </Card>
        {free ? (
          <Card title={t.free} sub={t.freeSub} />
        ) : (
          <Card title={t.q.price}>
            <div className={`${styles.fields} ${styles.cost}`}>
              <TextField star label={t.price} prefix="₹" inputMode="numeric" autoComplete="off" value={textOf(plan.price)} maxLength={5} error={bad('price') ? t.wrong.price : undefined} onChange={(e) => change({ price: wholeOf(e.target.value.replace(/\D/g, '')) })} onBlur={leave('price')} />
              <TextField star label={t.days} inputMode="numeric" autoComplete="off" value={textOf(plan.days)} maxLength={3} error={bad('days') ? t.wrong.days : undefined} onChange={(e) => change({ days: wholeOf(e.target.value.replace(/\D/g, '')) })} onBlur={leave('days')} />
            </div>
          </Card>
        )}
        <Card title={t.q.numbers} sub={t.numbersSub}>
          <ul className={styles.numbers}>
            {PLAN_NUMBERS[role].map((what) => (
              <NumberLine
                key={what}
                what={what}
                label={numberLabel(t, role, what)}
                most={plan.limits[what] ?? null}
                before={now.limits[what] ?? standard.limits[what] ?? null}
                always={what === 'photos' || what === 'videoMinutes' || free}
                top={what === 'photos' ? LIMITS.planPhotos : what === 'videoMinutes' ? LIMITS.videoMinutes : what === 'team' ? TEAM.most : free ? LIMITS.freeListings : LIMITS.planNumber}
                wrong={bad(what)}
                onChange={(most) => change({ limits: { ...plan.limits, [what]: most } })}
                onLeave={leave(what)}
              />
            ))}
          </ul>
        </Card>
        <Card title={t.q.has} sub={t.hasSub}>
          <ul className={styles.ticks}>
            {PLAN_FEATURES[role].map((key) => (
              <li key={key}>
                <button type="button" role="checkbox" aria-checked={plan.features.includes(key)} onClick={() => change({ features: PLAN_FEATURES[role].filter((one) => (one === key) !== plan.features.includes(one)) })}>
                  <TickBox />
                  <span>
                    <b>{messages.switches.names[key]}</b>
                    <small>{messages.switches.about[key]}</small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <p className={styles.always}>{fill(t.always, { l: t.alwaysIn[role] })}</p>
        </Card>
        {free ? null : (
          <Card title={t.q.choose} sub={t.chooseSub}>
            <Switch label={t.choose} on={plan.on} onText={messages.security.on} offText={messages.security.off} onChange={(on) => change({ on })} />
          </Card>
        )}
      </div>
      <div className={styles.side}>
        <p className={styles.seen}>{t.preview}</p>
        <PlanCard role={role} plan={{ ...plan, price: plan.price || 0, days: plan.days || 0, limits: Object.fromEntries(Object.entries(plan.limits).map(([k, v]) => [k, Number.isNaN(v) ? 0 : v])) }} />
        <section className={settings.card} aria-label={t.save}>
          <p className={settings.sub}>{free ? t.freeFoot : t.foot}</p>
          <Button fullWidth disabled={changes.length === 0} onClick={() => setAsking(true)}>
            {t.save}
          </Button>
          <ResetToDefault sub={counts} lines={lines(standard)} send={send(standard)} onDone={saved} />
        </section>
      </div>
      {asking ? (
        <ReasonDialog
          title={t.ask}
          sub={`${changes.map((l) => `${l.label}: ${l.now} → ${l.standard}`).join('. ')}. ${counts}`}
          button={t.save}
          send={send(plan)}
          onClose={() => setAsking(false)}
          onDone={() => {
            saved();
            toast({ name: plan.name[locale], text: messages.settings.saved });
          }}
        />
      ) : null}
    </div>
  );
}

function Card({ title, sub, children }: { title: string; sub?: string; children?: ReactNode }) {
  return (
    <section className={settings.card} aria-label={title}>
      <p className={settings.heading}>{title}</p>
      {sub ? <p className={settings.sub}>{sub}</p> : null}
      {children}
    </section>
  );
}

/** One number of the plan, or "No limit". */
function NumberLine({ what, label, most, before, always, top, wrong, onChange, onLeave }: { what: PlanNumber; label: string; most: number | null; /** Comes back when "No limit" is taken off. */ before: number | null; /** There is always a number. */ always: boolean; top: number; wrong: boolean; onChange: (most: number | null) => void; onLeave: () => void }) {
  const { messages } = usePreferences();
  const t = messages.plans;
  const id = useId();
  const help = what === 'leads' || what === 'team' ? t.help[what] : null;
  return (
    <li>
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        data-field
        inputMode="numeric"
        autoComplete="off"
        disabled={most === null}
        aria-invalid={wrong || undefined}
        aria-describedby={wrong ? `${id}-note` : undefined}
        value={most === null ? '∞' : textOf(most)}
        maxLength={4}
        onChange={(e) => onChange(wholeOf(e.target.value.replace(/\D/g, '')))}
        onBlur={onLeave}
      />
      {wrong ? (
        <p id={`${id}-note`} role="alert" className={styles.bad}>
          {fill(t.wrong.number, { n: top })}
        </p>
      ) : null}
      {always ? null : (
        <button type="button" role="checkbox" aria-checked={most === null} aria-label={`${label}: ${t.none}`} className={styles.free} onClick={() => onChange(most === null ? (before ?? Math.min(10, top)) : null)}>
          <TickBox size={20} />
          {t.none}
        </button>
      )}
      {help ? <small>{help}</small> : null}
    </li>
  );
}
