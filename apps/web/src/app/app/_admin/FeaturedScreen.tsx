'use client';

import Link from 'next/link';
import { useCallback, useState } from 'react';
import { Button } from '../../../components/Button';
import { usePreferences } from '../../../components/PreferencesProvider';
import { placeText } from '../../../components/project/project-look';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { dateText, indiaTime, todayDay } from '../../../lib/date';
import { CROWN } from '../../../lib/page-icons';
import { useTabInAddress } from '../../../lib/useTabInAddress';
import { AdsOfMembers } from './AdsOfMembers';
import banners from './Banners.module.css';
import { ControlLines } from './ControlLines';
import lines from './ControlLines.module.css';
import { AddButton, type Column, ControlCard, ControlTable, ControlTabs, NameCell, RowButton, useControlTable } from './ControlTable';
import control from './ControlTable.module.css';
import eventStyles from './Events.module.css';
import { type AdTab, FEATURED_TABS, type FeaturedAsked, type FeaturedShow, type FeaturedSpot, type FeaturedTab } from './featured-types';
import styles from './Featured.module.css';
import { FeaturedAdd, FeaturedAnswer, FeaturedChange } from './FeaturedDialogs';
import { Fact, InfoCard, type State, StateLine } from './InfoCard';
import { areaOf, nameOf } from './listing-types';
import { days, whenText } from './member-types';
import members from './Members.module.css';
import { SpotPicture } from './SpotMark';
import { FIRST, type Place, useList } from './useList';
import { useRefresh } from './useRefresh';

type Row = FeaturedSpot | FeaturedAsked;
type Open = { do: 'add' } | { do: 'days' | 'stop'; spot: FeaturedSpot } | { do: 'yes' | 'no'; asked: FeaturedAsked };
const isAsked = (r: Row): r is FeaturedAsked => 'ticket' in r;
const DAY_MS = 86_400_000;
const SHOW_WORDS: Partial<Record<FeaturedShow, string>> = { asked: 'asked', over: 'over', ads: 'ads' };

/** Super Admin > Featured (P1 "Featured / premium listing"; Phase 10.13): what stands first on the start page, and what members asked support for. */
export function FeaturedScreen() {
  const { messages, locale } = usePreferences();
  const { featured: t, admin: a, deletions, project: words } = messages;
  const toast = useToast();
  const wide = useControlTable();
  const [show, setShow] = useTabInAddress<FeaturedShow>('show', 'now', SHOW_WORDS);
  const tab = show === 'ads' ? 'now' : show;
  const [place, setPlace] = useState<Place>(FIRST);
  const [numbers, setNumbers] = useState<Record<FeaturedTab, number> | null>(null);
  const [waiting, setWaiting] = useState(0);
  const [open, setOpen] = useState<Open | null>(null);
  /** Phone: the one in the card. */
  const [card, setCard] = useState<string | null>(null);
  const loadNumbers = useCallback(async () => {
    const [spots, ads] = await Promise.all([api<Record<FeaturedTab, number>>('/admin/featured/numbers'), api<Record<AdTab, number>>('/admin/ads/numbers')]);
    if (spots.ok) setNumbers(spots.data);
    if (ads.ok) setWaiting(ads.data.asked);
  }, []);
  useRefresh(loadNumbers);
  const list = useList<Row>(tab === 'asked' ? '/admin/featured/asked' : `/admin/featured?tab=${tab}`, place, setPlace);

  const title = (r: Row) => (r.person ? r.person.name : r.listing ? nameOf(r.listing, messages, locale) : (r.project?.name ?? words.noName));
  const where = (r: Row) => (r.person ? [t.of[r.person.of === 'SHOP' ? 'shop' : 'broker'], r.person.city].filter(Boolean).join(' · ') : r.listing ? areaOf(r.listing, messages, locale) : r.project ? `${t.of.project} · ${placeText(r.project, locale)}` : '');
  const href = (r: Row) => (r.person ? `/app/members/${r.owner.id}` : r.listing ? `/app/listings/${r.listing.id}` : `/app/projects/${r.project?.id}`);
  const stateOf = (r: Row): State | null => {
    if (tab === 'over') return null;
    if (!r.open) return { tone: 'warn', text: t.closed };
    if (isAsked(r)) return r.there ? { tone: 'ok', text: t.title } : null;
    return { tone: 'ok', text: fill(deletions.left, { d: days(Math.max(1, (Date.parse(indiaTime(r.until).day) - Date.parse(todayDay())) / DAY_MS), locale) }) };
  };
  const done = (text: string) => {
    setOpen(null);
    setCard(null);
    toast(text);
    void list.load();
    void loadNumbers();
  };
  const countOf = (value: FeaturedShow) => (value === 'ads' ? waiting : numbers?.[value]);
  const tabs = (
    <ControlTabs
      label={t.title}
      value={show}
      onChange={(next) => {
        setShow(next);
        setPlace(FIRST);
        setCard(null);
      }}
      options={[...FEATURED_TABS, 'ads' as const].map((value) => ({ value, label: countOf(value) ? `${t.tabs[value]} (${countOf(value)})` : t.tabs[value] }))}
    />
  );
  if (show === 'ads') return <AdsOfMembers tabs={tabs} onDecided={() => void loadNumbers()} />;
  const add = <AddButton text={t.add} onClick={() => setOpen({ do: 'add' })} />;
  const note = tab === 'now' ? <p className={`${banners.note} ${wide ? eventStyles.under : ''}`}>{t.note}</p> : null;
  const empty = { icon: CROWN, title: t.none[tab][0] ?? '', sub: t.none[tab][1] };
  const owner = (r: Row) => (
    <>
      <Link href={`/app/members/${r.owner.id}`} prefetch={false} className={`${control.link} ${styles.whole}`}>
        {r.owner.fullName}
      </Link>
      <span className={styles.two}>{r.owner.company ?? messages.panel.role[r.owner.role]}</span>
    </>
  );
  /** He paid for it himself. */
  const paid = (r: Row) => (isAsked(r) || !r.paid ? null : r.checked ? messages.promote.admin.inCheck : messages.promote.admin.paidPlace);
  const name = (r: Row) => (
    <Link href={href(r)} prefetch={false} className={`${control.link} ${styles.whole}`}>
      {title(r)}
    </Link>
  );
  const dialogs = !open ? null : open.do === 'add' ? (
    <FeaturedAdd onClose={() => setOpen(null)} onDone={done} />
  ) : 'asked' in open ? (
    <FeaturedAnswer asked={open.asked} yes={open.do === 'yes'} name={title(open.asked)} onClose={() => setOpen(null)} onDone={done} />
  ) : (
    <FeaturedChange spot={open.spot} stop={open.do === 'stop'} name={title(open.spot)} onClose={() => setOpen(null)} onDone={done} />
  );

  if (wide) {
    const columns: Column<Row>[] = [
      { label: t.what, cell: (r) => <NameCell square mark={<SpotPicture spot={r} />} name={name(r)} sub={[where(r), paid(r)].filter(Boolean).join(' · ')} /> },
      { label: t.owner, width: 200, cell: owner },
      ...(tab === 'asked' ? [{ label: t.words, width: 270, cell: (r: Row) => <span className={styles.words}>{isAsked(r) ? (r.words ?? '—') : null}</span> }] : []),
      { label: tab === 'asked' ? t.asked : t.lastDay, width: tab === 'asked' ? 170 : 130, cell: (r) => <span className={control.date}>{isAsked(r) ? whenText(a, r.at) : dateText(r.until)}</span> },
      ...(tab === 'now' ? [{ label: t.left, width: 190, cell: (r: Row) => <StateLine {...(stateOf(r) ?? { tone: 'off', text: '' })} /> }] : []),
    ];
    return (
      <div className={`${members.page} ${control.page}`}>
        <ControlCard head={tabs} right={add}>
          {note}
          <ControlTable
            list={list}
            empty={empty}
            columns={columns}
            action={{
              label: a.action,
              width: tab === 'asked' ? 160 : 210,
              cell: (r) =>
                isAsked(r) ? (
                  <>
                    <RowButton text={t.yes} name={title(r)} disabled={!r.open} onClick={() => setOpen({ do: 'yes', asked: r })} />
                    <RowButton text={t.no} name={title(r)} onClick={() => setOpen({ do: 'no', asked: r })} />
                  </>
                ) : tab === 'now' ? (
                  <>
                    <RowButton text={t.change} name={title(r)} onClick={() => setOpen({ do: 'days', spot: r })} />
                    <RowButton text={t.stop} name={title(r)} onClick={() => setOpen({ do: 'stop', spot: r })} />
                  </>
                ) : null,
            }}
          />
        </ControlCard>
        {dialogs}
      </div>
    );
  }
  const shown = list.items?.find((r) => r.id === card);
  const state = shown && stateOf(shown);
  return (
    <div className={lines.page}>
      {tabs}
      <ControlLines
        list={list}
        add={add}
        strip={note}
        empty={empty}
        onOpen={(r) => setCard(r.id)}
        line={(r) => ({ mark: <SpotPicture spot={r} />, name: title(r), badge: stateOf(r) ?? undefined, sub: <p className={lines.small}>{where(r)}</p>, third: <div className={lines.third}>{isAsked(r) ? `${t.asked}: ${dateText(r.at)}` : `${t.lastDay}: ${dateText(r.until)}`}</div> })}
      />
      {dialogs ??
        (shown ? (
          <InfoCard
            mark={<SpotPicture spot={shown} />}
            name={title(shown)}
            under={state ? <StateLine {...state} /> : where(shown)}
            alerts={shown.open || tab === 'over' ? [] : [t.closedSub]}
            facts={
              <>
                <Fact label={messages.site.program.where}>{where(shown)}</Fact>
                <Fact label={t.owner}>{owner(shown)}</Fact>
                {paid(shown) ? <Fact label={messages.promote.admin.payState}>{paid(shown)}</Fact> : null}
                <Fact label={isAsked(shown) ? t.asked : t.lastDay}>{isAsked(shown) ? whenText(a, shown.at) : dateText(shown.until)}</Fact>
                <Fact label={t.what}>
                  <Link href={href(shown)} prefetch={false} className={`${control.link} ${styles.whole}`}>
                    {a.view}
                  </Link>
                </Fact>
              </>
            }
            text={isAsked(shown) && shown.words ? <p className={styles.all}>{shown.words}</p> : null}
            buttons={
              isAsked(shown)
                ? [
                    <Button key="no" variant="secondary" fullWidth onClick={() => setOpen({ do: 'no', asked: shown })}>
                      {t.no}
                    </Button>,
                    <Button key="yes" fullWidth disabled={!shown.open} onClick={() => setOpen({ do: 'yes', asked: shown })}>
                      {t.yes}
                    </Button>,
                  ]
                : tab === 'now'
                  ? [
                      <Button key="stop" variant="secondary" fullWidth onClick={() => setOpen({ do: 'stop', spot: shown })}>
                        {t.stop}
                      </Button>,
                      <Button key="days" fullWidth onClick={() => setOpen({ do: 'days', spot: shown })}>
                        {t.change}
                      </Button>,
                    ]
                  : []
            }
            onClose={() => setCard(null)}
          />
        ) : null)}
    </div>
  );
}
