'use client';

import { type FeatureKey, type FeatureRole, PLAN_FEATURES, PLAN_TIERS } from '@aangan/validation';
import { useCallback, useState } from 'react';
import { Badge, type BadgeTone, Chip } from '../../../components/Chip';
import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import type { Messages } from '../../../i18n/messages';
import { api } from '../../../lib/api';
import { dayDate } from '../../../lib/date';
import * as page from '../../../lib/page-icons';
import { ADD_ICON, SECTION_ICON } from '../../../lib/panel-nav';
import settings from '../Settings.module.css';
import { ControlLines } from './ControlLines';
import lines from './ControlLines.module.css';
import { ControlCard, ControlTable, ControlTabs, NameCell, RowButton, useControlTable } from './ControlTable';
import control from './ControlTable.module.css';
import { type AnyFeature, exceptionsOf, type FeatureRule, featuresOf, hasDays, ruleOf, type FeatureState, type Place, PLACES, stateFor, type Who } from './feature-types';
import { FeatureDialog } from './FeatureDialog';
import styles from './Features.module.css';
import login from './LoginSettings.module.css';
import { usePlans } from './PlansScreen';
import { MemberFinder } from './MemberFinder';
import { ResetToDefault } from './ResetToDefault';
import { useRefresh } from './useRefresh';

const ICONS: Record<AnyFeature, string> = {
  panel: page.SLIDERS,
  vendors: page.TAG,
  brokers: page.FEE,
  money: page.BILL,
  locker: page.LOCK,
  projects: SECTION_ICON.projects,
  find: page.SEARCH,
  listings: SECTION_ICON.home,
  enquiries: page.TALK,
  customers: SECTION_ICON.customers,
  deals: page.CHECK,
  diary: page.DIARY,
  network: page.MEGAPHONE,
  requirements: page.NOTE,
  homeSetup: page.HEART,
  loan: page.BANK,
  papers: page.PAPER,
  friends: ADD_ICON.customer,
  team: ADD_ICON.member,
  land: page.LAND,
  services: page.TAG,
  oldWork: page.PICTURES,
  ratings: page.STAR,
  profile: page.FACE,
  reports: page.REPORT,
  siteMap: ICON.globe,
  siteDirectory: page.BAG,
  siteProjects: SECTION_ICON.projects,
  siteHomeSetup: page.HEART,
  siteEvents: ADD_ICON.visit,
};
const TONES: Record<FeatureState, BadgeTone> = { ON: 'ok', SOON: 'warn', LOCK: 'info', HIDDEN: 'off' };
const stateText = (m: Messages, state: FeatureState) => (state === 'ON' ? m.switches.on : m.switches.looks[state]);
/** "01/01/2027 to 05/01/2027". */
const spanText = (m: Messages, { from, until }: FeatureRule) => fill(m.switches.span[from && until ? 'both' : from ? 'from' : 'until'], { a: from ? dayDate(from) : '', b: until ? dayDate(until) : '' });
const placeText = (m: Messages, place: Place) => (place === 'SITE' || place === 'ALL' ? m.switches.places[place] : m.panel.role[place]);

/** Aangan control > "Features on and off" (P1 Master Control 1, 2, 3, 6; Phase 10.5): panel by panel what is on, and for whom it is another way. */
export function FeaturesScreen({ start }: { start: Place }) {
  const { messages, locale } = usePreferences();
  const t = messages.switches;
  const { all: plans } = usePlans();
  const wide = useControlTable();
  const toast = useToast();
  const [place, setPlace] = useState<Place>(start);
  const [rules, setRules] = useState<FeatureRule[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<{ feature: AnyFeature; who: Who } | null>(null);
  const [finding, setFinding] = useState(false);
  const load = useCallback(async () => {
    const res = await api<FeatureRule[]>('/admin/features');
    setFailed(!res.ok);
    if (res.ok) setRules(res.data);
  }, []);
  useRefresh(load);

  /** For one member also what his plan does not have. */
  const choose = async (feature: AnyFeature, who: Who) => {
    setOpen({ feature, who });
    if (!who.member) return;
    const res = await api<FeatureKey[]>(`/admin/features/plan/${who.member.id}`);
    if (res.ok) setOpen((now) => (now?.feature === feature && now.who.member?.id === who.member?.id ? { feature, who: { ...who, locked: res.data } } : now));
  };

  type Row = { id: AnyFeature };
  const all = rules ?? [];
  const list = { items: rules ? featuresOf(place).map((id): Row => ({ id })) : null, failed, load };
  const empty = { icon: page.SLIDERS, title: t.title };
  const state = (id: AnyFeature) => <Badge tone={TONES[stateFor(all, id, place)]}>{stateText(messages, stateFor(all, id, place))}</Badge>;
  /** The plans of this role that do not have it: "Basic, Normal". */
  const without = (id: AnyFeature): string => {
    const role = place === 'SITE' || place === 'ALL' ? null : place;
    if (!role || !plans || !(PLAN_FEATURES[role] as readonly AnyFeature[]).includes(id)) return '';
    return PLAN_TIERS.map((tier) => plans.plans[role][tier]).flatMap(({ features, name }) => ((features as AnyFeature[]).includes(id) ? [] : [name[locale]])).join(', ');
  };
  /** "On the free demo: Locked · 2 members". */
  const others = (id: AnyFeature): string => {
    const found = exceptionsOf(all, id, place);
    const members = new Set(found.flatMap((r) => (r.member ? [r.member.id] : []))).size;
    const days = ruleOf(all, id, place, {}, true);
    return [
      ...(days ? [`${spanText(messages, days)}: ${stateText(messages, days.state)}`] : []),
      ...found.filter((r) => !r.member).map((r) => `${[place === 'ALL' && r.role ? messages.panel.role[r.role] : null, r.plan ? t.plans[r.plan] : null].filter(Boolean).join(', ')}${hasDays(r) ? `, ${spanText(messages, r)}` : ''}: ${stateText(messages, r.state)}`),
      ...(without(id) ? [fill(t.notInPlan, { p: without(id) })] : []),
      ...(members ? [members === 1 ? t.oneMember : fill(t.members, { n: members })] : []),
    ].join(' · ');
  };
  /** So many settings of this panel are not as Aangan came. */
  const label = (value: Place) => {
    const n = all.filter((r) => (value === 'SITE' ? r.feature.startsWith('site') : value === 'ALL' ? r.scope === 'ALL' && !r.feature.startsWith('site') : (r.role ?? r.member?.role) === value)).length;
    return n > 0 ? `${placeText(messages, value)} (${n})` : placeText(messages, value);
  };
  const ruleLabel = (r: FeatureRule) => [r.feature.startsWith('site') ? t.places.SITE : r.member ? r.member.name : r.role ? messages.panel.role[r.role] : t.places.ALL, r.plan ? t.plans[r.plan] : null, t.names[r.feature], hasDays(r) ? spanText(messages, r) : null].filter(Boolean).join(' · ');
  const mark = (id: AnyFeature) => <Icon path={ICONS[id]} size={20} strokeWidth={1.9} />;
  const change = (feature: AnyFeature) => setOpen({ feature, who: {} });

  return (
    <div className={login.page}>
      {wide ? (
        <ControlCard head={<ControlTabs label={t.where} value={place} onChange={setPlace} options={PLACES.map((value) => ({ value, label: label(value) }))} />}>
          <ControlTable
            list={list}
            empty={empty}
            columns={[
              { label: t.feature, cell: ({ id }) => <NameCell square mark={mark(id)} name={t.names[id]} sub={t.about[id]} /> },
              { label: t.now, width: 170, cell: ({ id }) => state(id) },
              ...(place === 'SITE' && !all.some((r) => r.feature.startsWith('site') && hasDays(r)) ? [] : [{ label: t.other, width: 330, cell: ({ id }: Row) => <span className={control.other}>{others(id) || t.nobody}</span> }]),
            ]}
            action={{ label: messages.admin.action, width: 130, cell: ({ id }) => <RowButton text={t.change} name={t.names[id]} onClick={() => change(id)} /> }}
          />
          <p className={styles.foot}>{t.closest}</p>
        </ControlCard>
      ) : (
        <div className={lines.page}>
          <div role="group" aria-label={t.where} className={styles.places}>
            {PLACES.map((value) => (
              <Chip key={value} selected={place === value} onClick={() => setPlace(value)}>
                {label(value)}
              </Chip>
            ))}
          </div>
          <ControlLines
            list={list}
            empty={empty}
            onOpen={({ id }) => change(id)}
            line={({ id }) => ({ mark: mark(id), name: t.names[id], badge: { tone: TONES[stateFor(all, id, place)], text: stateText(messages, stateFor(all, id, place)) }, sub: <p className={lines.small}>{others(id) || t.about[id]}</p> })}
          />
          <p className={login.hint}>{t.closest}</p>
        </div>
      )}
      {rules ? (
        <section className={`${settings.card} ${login.reset}`} aria-label={messages.reset.title}>
          <ResetToDefault
            sub={t.resetSub}
            lines={rules.map((r) => ({ label: ruleLabel(r), now: stateText(messages, r.state), standard: t.on }))}
            send={(reason) => api('/admin/features/reset', { method: 'POST', body: { reason } })}
            onDone={() => void load()}
          />
        </section>
      ) : null}
      {open && finding ? (
        <MemberFinder
          title={t.find}
          sub={t.findSub}
          role={place === 'ALL' || place === 'SITE' ? undefined : place}
          not=""
          onPick={(m) => {
            void choose(open.feature, { member: { id: m.id, name: m.fullName, role: m.role as FeatureRole, status: m.status } });
            setFinding(false);
          }}
          onClose={() => setFinding(false)}
        />
      ) : open ? (
        <FeatureDialog
          // Another choice of "for whom" starts from how it is for them.
          key={`${open.who.plan} ${open.who.member?.id}`}
          feature={open.feature}
          place={place}
          who={open.who}
          rules={all}
          onWho={(who: Who | 'find') => (who === 'find' ? setFinding(true) : void choose(open.feature, who))}
          onClose={() => setOpen(null)}
          onDone={() => {
            setOpen(null);
            toast(messages.settings.saved);
            void load();
          }}
        />
      ) : null}
    </div>
  );
}
