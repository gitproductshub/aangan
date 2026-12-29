'use client';

import { FOLLOW_LISTS, type FollowList } from '@aangan/validation';
import Link from 'next/link';
import { useCallback, useState } from 'react';
import { Badge, Chip } from '../../../components/Chip';
import { Icon, ICON } from '../../../components/icons';
import { OptionGroup } from '../../../components/OptionGroup';
import { usePreferences } from '../../../components/PreferencesProvider';
import { fill, LOCALE_NAMES, LOCALES } from '../../../i18n/config';
import { FOLLOW_TEXTS } from '../../../i18n/follow-texts';
import { api } from '../../../lib/api';
import { dateText } from '../../../lib/date';
import { PHONE } from '../../../lib/page-icons';
import { initials } from '../../../lib/panel-nav';
import { ControlLines } from '../_admin/ControlLines';
import { type Column, ControlCard, ControlTable, NameCell, TICK, useControlTable } from '../_admin/ControlTable';
import { Fact, InfoCard, StateLine } from '../_admin/InfoCard';
import { joinedText, stateLabel, STATE_TONE } from '../_admin/member-types';
import { RoleAndCity } from '../_admin/MemberRows';
import members from '../_admin/Members.module.css';
import { FIRST, type Place, useList } from '../_admin/useList';
import { useRefresh } from '../_admin/useRefresh';
import { useMember } from '../member-context';
import property from '../_property/Property.module.css';
import support from '../_support/Support.module.css';
import tickets from '../_tickets/Tickets.module.css';
import type { CareLine, Talk } from './care-types';
import styles from './Follow.module.css';
import { NumberBox } from './NumberBox';
import { CallCard } from './TalkCards';

interface FollowLine extends CareLine {
  demoEndsAt: string | null;
  last: Pick<Talk, 'kind' | 'result' | 'at' | 'againOn'> | null;
  steps: { profile: boolean; first: boolean; rera: boolean } | null;
}
const STEPS = ['profile', 'first', 'rera'] as const;

/** Whom to call today (P7 "Member se baat"; Phase 9.9): five lists that fill themselves. A tap opens the number, the words for WhatsApp and then how it went. */
export function FollowScreen({ start = 'TODAY' }: { start?: FollowList }) {
  const { messages } = usePreferences();
  const { followUp: t, admin: a, care } = messages;
  const wide = useControlTable();
  const [list, setList] = useState<FollowList>(start);
  const [everybody, setEverybody] = useState(false);
  const [place, setPlace] = useState<Place>(FIRST);
  const [numbers, setNumbers] = useState<Record<FollowList, number> | null>(null);
  const [open, setOpen] = useState<FollowLine | null>(null);
  const [calling, setCalling] = useState<string | null>(null);
  const load = useCallback(async () => {
    const res = await api<Record<FollowList, number>>('/follow-up/numbers');
    if (res.ok) setNumbers(res.data);
  }, []);
  useRefresh(load);
  const rows = useList<FollowLine>(`/follow-up?${new URLSearchParams({ list, ...(everybody && list !== 'TODAY' && { everybody: '1' }) })}`, place, setPlace);
  const tabs = (
    <div role="group" aria-label={t.show} className={members.tabs}>
      {FOLLOW_LISTS.map((v) => (
        <button
          key={v}
          type="button"
          aria-pressed={list === v}
          className={members.tab}
          onClick={() => {
            setList(v);
            setPlace(FIRST);
          }}
        >
          {t.lists[v]}
          {numbers ? <span className={members.tabCount}>{numbers[v]}</span> : null}
        </button>
      ))}
    </div>
  );
  const all =
    list === 'TODAY' ? null : (
      <Chip
        selected={everybody}
        onClick={() => {
          setEverybody(!everybody);
          setPlace(FIRST);
        }}
      >
        {t.everybody}
      </Chip>
    );
  /** Why he stands here. */
  const why = (m: FollowLine) => (list === 'TODAY' ? fill(t.why.TODAY, { d: dateText(m.last?.againOn ?? m.createdAt) }) : list === 'ENDING' || list === 'OVER' ? fill(t.why[list], { d: dateText(m.demoEndsAt ?? m.createdAt) }) : fill(t.why[list], { d: dateText(m.createdAt) }));
  const last = (m: FollowLine) => (m.last ? [m.last.result ? care.results[m.last.result] : care.kinds[m.last.kind], dateText(m.last.at)].join(', ') : t.neverCalled);
  const steps = (m: FollowLine) =>
    m.steps ? (
      <ul className={styles.steps} aria-label={t.steps}>
        {STEPS.map((s) => (
          <li key={s} data-done={m.steps?.[s] || undefined}>
            <Icon path={m.steps?.[s] ? TICK : ICON.close} size={13} strokeWidth={2.6} />
            {t.step[s]}
          </li>
        ))}
      </ul>
    ) : null;
  const empty = { icon: PHONE, good: true, title: t.none[list][0] ?? '', sub: t.none[list][1] };
  const refresh = () => {
    void rows.load();
    void load();
  };
  const cards = (
    <>
      {open ? (
        <OneCard
          list={list}
          member={open}
          why={why(open)}
          last={last(open)}
          steps={steps(open)}
          onClose={() => setOpen(null)}
          onCalled={() => {
            setCalling(open.id);
            setOpen(null);
          }}
        />
      ) : null}
      {calling ? <CallCard id={calling} onClose={() => setCalling(null)} onDone={refresh} /> : null}
    </>
  );
  if (wide) {
    const columns: Column<FollowLine>[] = [
      { label: a.member, cell: (m) => <NameCell mark={initials(m.fullName)} name={m.fullName} sub={m.business ?? m.email} /> },
      { label: a.role, width: 210, cell: (m) => <RoleAndCity role={m.role} city={m.city} /> },
      { label: t.whyHere, width: 290, cell: (m) => (m.steps ? <div className={styles.why}><span>{why(m)}</span>{steps(m)}</div> : why(m)) },
      { label: t.last, width: 210, cell: last },
      {
        label: t.call,
        width: 120,
        cell: (m) => (
          <button type="button" className={styles.call} aria-label={`${t.call}: ${m.fullName}`} onClick={() => setOpen(m)}>
            <Icon path={PHONE} size={16} strokeWidth={2} />
            {t.call}
          </button>
        ),
      },
    ];
    return (
      <div className={tickets.page}>
        <ControlCard head={tabs} right={all}>
          <ControlTable list={rows} columns={columns} empty={empty} />
        </ControlCard>
        {cards}
      </div>
    );
  }
  return (
    <div className={tickets.page}>
      {tabs}
      {all ? <div>{all}</div> : null}
      <ControlLines
        list={rows}
        line={(m) => ({
          mark: initials(m.fullName),
          name: m.fullName,
          sub: <RoleAndCity role={m.role} city={m.city} />,
          third: (
            <>
              <p className={styles.reason}>{why(m)}</p>
              {steps(m)}
              {m.last ? <p className={tickets.third}>{`${t.last}: ${last(m)}`}</p> : null}
            </>
          ),
        })}
        onOpen={setOpen}
        empty={empty}
      />
      {cards}
    </div>
  );
}

/** One member to call: why, how the last call went, the words for WhatsApp in his language, and the number. */
function OneCard({ list, member: m, why, last, steps, onClose, onCalled }: { list: FollowList; member: FollowLine; why: string; last: string; steps: React.ReactNode; onClose: () => void; onCalled: () => void }) {
  const { messages, locale } = usePreferences();
  const { followUp: t, admin: a } = messages;
  const { role, rights } = useMember();
  const [words, setWords] = useState(locale);
  const text = fill(FOLLOW_TEXTS[words][list], { name: m.fullName, d: dateText(m.demoEndsAt ?? m.createdAt) });
  return (
    <InfoCard
      mark={initials(m.fullName)}
      name={m.fullName}
      under={<StateLine tone={STATE_TONE[m.status]} text={stateLabel(a, m, locale)} />}
      who={{ role: m.role, city: m.city }}
      facts={
        <>
          <Fact label={t.whyHere}>{why}</Fact>
          {m.business ? <Fact label={t.business}>{m.business}</Fact> : null}
          <Fact label={a.joinedLabel}>{joinedText(a, m.createdAt)}</Fact>
          <Fact label={t.last}>{last}</Fact>
        </>
      }
      buttons={[
        ...(role === 'SUPER_ADMIN' || rights?.includes('members.view')
          ? [
              <Link key="open" href={`/app/members/${m.id}`} className={property.act} prefetch={false}>
                {messages.tickets.member}
              </Link>,
            ]
          : []),
        <button key="went" type="button" className={property.act} onClick={onCalled}>
          {messages.care.addCall}
        </button>,
      ]}
      onClose={onClose}
    >
      {steps}
      <div className={styles.words}>
        <p className={support.label}>{t.words}</p>
        <OptionGroup label={t.words} options={LOCALES.map((value) => ({ value, label: LOCALE_NAMES[value].label }))} value={words} onChange={setWords} />
        <blockquote lang={words}>{text}</blockquote>
        {m.phone ? <NumberBox path={`/care/members/${m.id}/number`} phone={m.phone} words={text} onUse={onCalled} /> : <Badge tone="off">{messages.tickets.noPhone}</Badge>}
      </div>
    </InfoCard>
  );
}
