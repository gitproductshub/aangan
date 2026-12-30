'use client';

import { FEATURE_PLANS } from '@aangan/validation';
import { useState } from 'react';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SelectBox } from '../../../components/SelectBox';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { Choices } from './Choices';
import { type AnyFeature, exceptionsOf, type FeatureRule, type FeatureState, type Place, ruleOf, stateFor, waysOf, type Who } from './feature-types';
import styles from './Features.module.css';
import { ReasonDialog } from './ReasonDialog';

const FIND = 'find';

/** One switch: for whom (everybody of the panel, demo or active, one member), how it is for them from now on, and why. */
export function FeatureDialog({ feature, place, who, rules, onWho, onClose, onDone }: { feature: AnyFeature; place: Place; who: Who; rules: FeatureRule[]; onWho: (who: Who | 'find') => void; onClose: () => void; onDone: () => void }) {
  const { messages } = usePreferences();
  const t = messages.switches;
  const own = ruleOf(rules, feature, place, who);
  const now = stateFor(rules, feature, place, who);
  const [to, setTo] = useState<FeatureState | 'SAME'>(now);
  const site = place === 'SITE';
  /** Its own setting can go: then it is as for the wider circle. "Everybody" of a website or of all panels has none. */
  const narrow = who.plan !== undefined || who.member !== undefined || (!site && place !== 'ALL');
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
      blocked={to === (own?.state ?? now)}
      send={(reason) =>
        api('/admin/features', {
          method: 'POST',
          body: { feature, to, reason, ...(who.member ? { scope: 'MEMBER', memberId: who.member.id } : who.plan ? { scope: 'PLAN', role: place, plan: who.plan } : site || place === 'ALL' ? { scope: 'ALL' } : { scope: 'ROLE', role: place }) },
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
      <Choices label={t.to} value={to} onChange={setTo} options={[...waysOf(feature, place), ...(own && narrow ? (['SAME'] as const) : [])].map((way) => ({ value: way, title: t.ways[way][0] ?? '', sub: about(way) }))} />
    </ReasonDialog>
  );
}
