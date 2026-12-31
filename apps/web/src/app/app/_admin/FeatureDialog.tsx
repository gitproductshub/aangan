'use client';

import { FEATURE_PLANS, PLAN_FEATURES } from '@aangan/validation';
import Link from 'next/link';
import { useState } from 'react';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SelectBox } from '../../../components/SelectBox';
import { TextField } from '../../../components/TextField';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { dayDate, dayOf, todayDay, typeDay } from '../../../lib/date';
import { Choices } from './Choices';
import { type AnyFeature, exceptionsOf, type FeatureRule, type FeatureState, type Place, ruleOf, stateFor, waysOf, type Who } from './feature-types';
import styles from './Features.module.css';
import { ReasonDialog } from './ReasonDialog';

const FIND = 'find';
const rightDay = (day: string) => /^20\d\d-\d\d-\d\d$/.test(day) && !Number.isNaN(Date.parse(day)) && new Date(day).toISOString().slice(0, 10) === day;

/** One switch: for whom (everybody of the panel, demo or active, one member), how it is for them from now on, and why. */
export function FeatureDialog({ feature, place, who, rules, onWho, onClose, onDone }: { feature: AnyFeature; place: Place; who: Who; rules: FeatureRule[]; onWho: (who: Who | 'find') => void; onClose: () => void; onDone: () => void }) {
  const { messages } = usePreferences();
  const t = messages.switches;
  const own = ruleOf(rules, feature, place, who);
  const timed = ruleOf(rules, feature, place, who, true);
  const now = stateFor(rules, feature, place, who, true);
  // "Only for some days" first where that is what stands there.
  const [days, setDays] = useState(timed !== null);
  const [from, setFrom] = useState(timed?.from ? dayDate(timed.from) : '');
  const [until, setUntil] = useState(timed?.until ? dayDate(timed.until) : '');
  // What his plan has comes a moment later: until he taps one, it shows how it is.
  const [picked, setPicked] = useState<FeatureState | 'SAME' | null>(null);
  const to = picked ?? timed?.state ?? now;
  const [first, last] = [from, until].map((text) => (text === '' ? null : dayOf(text))) as [string | null, string | null];
  const wrong = { from: first !== null && !rightDay(first), until: last !== null && (!rightDay(last) || last < todayDay() || (first !== null && last < first)) };
  const sameDays = timed !== null && timed.state === to && timed.from === first && timed.until === last;
  const blocked = days ? to !== 'SAME' && (wrong.from || wrong.until || (first === null && last === null) || sameDays) : to === (own?.state ?? now);
  const site = place === 'SITE';
  /** Its own setting can go: then it is as for the wider circle. "Everybody" of a website or of all panels has none. */
  const narrow = who.plan !== undefined || who.member !== undefined || (!site && place !== 'ALL');
  const ticked = !site && place !== 'ALL' && (PLAN_FEATURES[place] as readonly AnyFeature[]).includes(feature);
  const about = (way: FeatureState | 'SAME') => (site && way === 'SOON' ? t.sitesoon : site && way === 'HIDDEN' ? t.sitehidden : feature === 'panel' && way === 'SOON' ? t.panelsoon : feature === 'panel' && way === 'LOCK' ? t.panellock : (t.ways[way][1] ?? ''));

  const people = exceptionsOf(rules, feature, place).flatMap((r) => (r.member ? [r.member] : []));
  if (who.member && !people.some((m) => m.id === who.member?.id)) people.unshift(who.member);
  const withState = (name: string, one: Who) => {
    const state = stateFor(rules, feature, place, one);
    return `${name} (${state === 'ON' ? t.on : t.looks[state]})`;
  };
  const everybody = place === 'ALL' || site ? t.everybody : fill(t.everyRole, { r: messages.panel.role[place] });
  const options = [
    { value: '', label: withState(everybody, {}) },
    ...(place === 'ALL' ? [] : FEATURE_PLANS.map((plan) => ({ value: plan, label: withState(t.plans[plan], { plan }) }))),
    ...people.map((m) => ({ value: m.id, label: withState(m.name, { member: m }) })),
    { value: FIND, label: t.another },
  ];
  const value = who.member?.id ?? who.plan ?? '';

  return (
    <ReasonDialog
      title={t.names[feature]}
      sub={t.askSub}
      button={messages.staff.save}
      blocked={blocked}
      send={(reason) =>
        api('/admin/features', {
          method: 'POST',
          body: { feature, to, reason, ...(days && (to === 'SAME' ? { timed: true } : { ...(first && { from: first }), ...(last && { until: last }) })), ...(who.member ? { scope: 'MEMBER', memberId: who.member.id } : who.plan ? { scope: 'PLAN', role: place, plan: who.plan } : site || place === 'ALL' ? { scope: 'ALL' } : { scope: 'ROLE', role: place }) },
        })
      }
      onClose={onClose}
      onDone={onDone}
    >
      {site ? null : (
        <div className={styles.who}>
          <p className={styles.label}>{t.who}</p>
          <SelectBox
            className={styles.select}
            label={t.who}
            text={options.find((o) => o.value === value)?.label ?? ''}
            value={value}
            options={options}
            onChange={(next) => {
              const plan = FEATURE_PLANS.find((p) => p === next);
              const member = people.find((m) => m.id === next);
              onWho(next === FIND ? 'find' : plan ? { plan } : member ? { member } : {});
            }}
          />
        </div>
      )}
      <div className={styles.who}>
        <p className={styles.label}>{t.when}</p>
        <SelectBox
          className={styles.select}
          label={t.when}
          text={days ? t.someDays : t.lasting}
          value={days ? 'days' : 'lasting'}
          options={[
            { value: 'lasting', label: t.lasting },
            { value: 'days', label: t.someDays },
          ]}
          onChange={(next) => {
            setDays(next === 'days');
            setPicked(next === 'days' ? (timed?.state ?? to) : null);
          }}
        />
      </div>
      {ticked ? (
        <p className={styles.ticks}>
          {t.ticks} <Link href={`/app/settings/plans${place === 'CUSTOMER' ? '' : `?of=${place.toLowerCase()}`}`}>{t.toPlans}</Link>
        </p>
      ) : null}
      {days && to !== 'SAME' ? (
        <div className={styles.days}>
          <TextField label={t.fromDay} value={from} inputMode="numeric" autoComplete="off" placeholder="DD/MM/YYYY" error={from.length === 10 && wrong.from ? t.dayWrong : undefined} onChange={(e) => setFrom(typeDay(e.target.value))} />
          <TextField label={t.untilDay} value={until} inputMode="numeric" autoComplete="off" placeholder="DD/MM/YYYY" help={t.dayHelp} error={until.length === 10 && wrong.until ? t.dayWrong : undefined} onChange={(e) => setUntil(typeDay(e.target.value))} />
        </div>
      ) : null}
      <Choices label={t.to} value={to} onChange={setPicked} options={[...waysOf(feature, place), ...((days ? timed : own && narrow) ? (['SAME'] as const) : [])].map((way) => ({ value: way, title: (days && way === 'SAME' ? t.noDays[0] : t.ways[way][0]) ?? '', sub: days && way === 'SAME' ? (t.noDays[1] ?? '') : about(way) }))} />
    </ReasonDialog>
  );
}
