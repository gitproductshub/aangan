'use client';

import Link from 'next/link';
import { type ReactNode, useCallback, useState } from 'react';
import type { BannerKind, EventKind } from '@aangan/validation';
import { Button } from '../../../components/Button';
import { Icon } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import { api } from '../../../lib/api';
import { dateText } from '../../../lib/date';
import { eventWhen } from '../../../lib/event-when';
import { PLACE_ICON } from '../_promote/promote-types';
import { nameIn } from '../_property/property-types';
import banners from './Banners.module.css';
import { ControlLines } from './ControlLines';
import lines from './ControlLines.module.css';
import { ControlCard, ControlTable, ControlTabs, NameCell, RowButton, useControlTable } from './ControlTable';
import control from './ControlTable.module.css';
import events from './Events.module.css';
import { AD_TABS, type AdRow, type AdTab } from './featured-types';
import styles from './Featured.module.css';
import { Fact, InfoCard, type State, StateLine } from './InfoCard';
import { whenText } from './member-types';
import members from './Members.module.css';
import { ReasonDialog } from './ReasonDialog';
import records from './Records.module.css';
import { FIRST, type Place, useList } from './useList';
import { useRefresh } from './useRefresh';

/** Super Admin > Featured > Ads (P1 "Banner management for local advertisers and seminar events"; Phase 11.9): what members asked for. First the yes, then the money. */
export function AdsOfMembers({ tabs, onDecided }: { tabs: ReactNode; onDecided: () => void }) {
  const { messages, locale } = usePreferences();
  const { promote, admin: a, banners: b, site, events: e } = messages;
  const t = promote.admin;
  const toast = useToast();
  const wide = useControlTable();
  const [tab, setTab] = useState<AdTab>('asked');
  const [test, setTest] = useState(false);
  const [place, setPlace] = useState<Place>(FIRST);
  const [numbers, setNumbers] = useState<Record<AdTab, number> | null>(null);
  const [card, setCard] = useState<string | null>(null);
  const [asking, setAsking] = useState<{ row: AdRow; yes: boolean } | null>(null);
  const loadNumbers = useCallback(async () => {
    const res = await api<Record<AdTab, number>>(`/admin/ads/numbers${test ? '?test=1' : ''}`);
    if (res.ok) setNumbers(res.data);
  }, [test]);
  useRefresh(loadNumbers);
  const list = useList<AdRow>(`/admin/ads?tab=${tab}${test ? '&test=1' : ''}`, place, setPlace);

  const pick = (next: { tab?: AdTab; test?: boolean }) => {
    setTab(next.tab ?? tab);
    setTest(next.test ?? test);
    setPlace(FIRST);
    setCard(null);
  };
  const kindOf = (r: AdRow) => (r.of === 'BANNER' ? `${promote.names.BANNER} · ${b.kinds[r.kind as BannerKind]}` : `${promote.names.EVENT} · ${site.program.kinds[r.kind as EventKind]}`);
  const picture = (r: AdRow) => (r.photo ? <img src={r.photo.small} alt="" loading="lazy" className={styles.photo} /> : <Icon path={PLACE_ICON[r.of]} size={20} />);
  const stateOf = (r: AdRow): State => (tab === 'asked' ? { tone: 'warn', text: t.adTabs.asked } : r.checked ? { tone: 'warn', text: t.inCheck } : r.until ? { tone: 'ok', text: t.paidBy } : { tone: 'off', text: t.unpaid });
  const owner = (r: AdRow) => (
    <>
      <Link href={`/app/members/${r.owner.id}`} prefetch={false} className={`${control.link} ${styles.whole}`}>
        {r.owner.fullName}
      </Link>
      <span className={styles.two}>{messages.panel.role[r.owner.role]}</span>
    </>
  );
  const empty = { icon: PLACE_ICON.BANNER, good: tab === 'asked', title: t.adNone[tab][0] ?? '', sub: t.adNone[tab][1] };
  const which = <ControlTabs label={t.ads} value={tab} onChange={(next) => pick({ tab: next })} options={AD_TABS.map((value) => ({ value, label: numbers?.[value] ? `${t.adTabs[value]} (${numbers[value]})` : t.adTabs[value] }))} />;
  const tests = (
    <button type="button" className={records.tests} aria-pressed={test} onClick={() => pick({ test: !test })}>
      {messages.locker.admin.tests}
    </button>
  );
  const note = <p className={`${banners.note} ${wide ? events.under : ''}`}>{t.adsNote}</p>;
  const shown = list.items?.find((r) => r.id === card);
  const dialog = asking ? (
    <ReasonDialog
      title={asking.yes ? t.yesTitle : tab === 'asked' ? t.noTitle : t.stopTitle}
      sub={`${asking.row.title}. ${asking.yes ? t.yesSub : tab === 'asked' ? t.noSub : t.stopSub}`}
      button={asking.yes ? t.yes : tab === 'asked' ? t.no : t.stop}
      danger={!asking.yes}
      noReason={asking.yes}
      ready={asking.yes ? [] : t.readyNo}
      send={(reason) => api(`/admin/ads/${asking.row.of === 'BANNER' ? 'banners' : 'events'}/${asking.row.id}/${asking.yes ? 'yes' : 'no'}`, { method: 'POST', body: asking.yes ? {} : { reason } })}
      onClose={() => setAsking(null)}
      onDone={() => {
        toast(asking.yes ? t.saidYes : t.saidNo);
        setAsking(null);
        setCard(null);
        void list.load();
        void loadNumbers();
        onDecided();
      }}
    />
  ) : null;
  const info = shown ? (
    <InfoCard
      mark={picture(shown)}
      name={shown.title}
      under={<StateLine {...stateOf(shown)} />}
      facts={
        <>
          <Fact label={messages.featured.what}>{kindOf(shown)}</Fact>
          <Fact label={messages.featured.owner}>{owner(shown)}</Fact>
          {shown.startsAt && shown.endsAt ? <Fact label={site.program.when}>{eventWhen({ kind: shown.kind as EventKind, startsAt: shown.startsAt, endsAt: shown.endsAt })}</Fact> : null}
          {shown.of === 'EVENT' ? <Fact label={e.city}>{shown.city ? nameIn(shown.city, locale) : site.program.everywhere}</Fact> : null}
          {shown.place ? <Fact label={b.place}>{shown.place}</Fact> : null}
          {shown.price ? <Fact label={b.price}>{shown.price}</Fact> : null}
          {shown.link ? <Fact label={t.link}>{shown.link}</Fact> : null}
          <Fact label={t.askedOn}>{whenText(a, shown.askedAt)}</Fact>
          {shown.until ? <Fact label={messages.featured.lastDay}>{dateText(shown.until)}</Fact> : null}
        </>
      }
      text={
        <>
          {shown.photo ? <img className={styles.adBig} src={shown.photo.big} alt={shown.title} /> : null}
          {shown.text ? <p className={styles.all}>{shown.text}</p> : null}
        </>
      }
      buttons={
        tab === 'asked'
          ? [
              <Button key="no" variant="secondary" fullWidth onClick={() => setAsking({ row: shown, yes: false })}>
                {t.no}
              </Button>,
              <Button key="yes" fullWidth onClick={() => setAsking({ row: shown, yes: true })}>
                {t.yes}
              </Button>,
            ]
          : [
              <Button key="stop" variant="secondary" fullWidth onClick={() => setAsking({ row: shown, yes: false })}>
                {t.stop}
              </Button>,
            ]
      }
      onClose={() => setCard(null)}
    />
  ) : null;

  if (wide) {
    return (
      <div className={`${members.page} ${control.page}`}>
        <ControlCard head={tabs} right={tests}>
          <div className={`${events.under} ${styles.which}`}>{which}</div>
          {note}
          <ControlTable
            list={list}
            empty={empty}
            columns={[
              { label: messages.featured.what, cell: (r) => <NameCell square mark={picture(r)} name={r.title} sub={kindOf(r)} /> },
              { label: messages.featured.owner, width: 210, cell: owner },
              { label: t.askedOn, width: 180, cell: (r) => <span className={control.date}>{whenText(a, r.askedAt)}</span> },
              ...(tab === 'yes' ? [{ label: t.payState, width: 170, cell: (r: AdRow) => <StateLine {...stateOf(r)} /> }] : []),
            ]}
            action={{
              label: a.action,
              width: tab === 'asked' ? 230 : 180,
              cell: (r) => (
                <>
                  <RowButton text={t.look} name={r.title} onClick={() => setCard(r.id)} />
                  {tab === 'asked' ? <RowButton text={t.yes} name={r.title} onClick={() => setAsking({ row: r, yes: true })} /> : null}
                  <RowButton text={tab === 'asked' ? t.no : t.stop} name={r.title} onClick={() => setAsking({ row: r, yes: false })} />
                </>
              ),
            }}
          />
        </ControlCard>
        {dialog ?? info}
      </div>
    );
  }
  return (
    <div className={lines.page}>
      {tabs}
      <ControlLines
        list={list}
        add={tests}
        strip={
          <>
            {which}
            {note}
          </>
        }
        empty={empty}
        onOpen={(r) => setCard(r.id)}
        line={(r) => ({ mark: picture(r), name: r.title, badge: stateOf(r), sub: <p className={lines.small}>{kindOf(r)}</p>, third: <div className={lines.third}>{`${r.owner.fullName} · ${dateText(r.askedAt)}`}</div> })}
      />
      {dialog ?? info}
    </div>
  );
}
