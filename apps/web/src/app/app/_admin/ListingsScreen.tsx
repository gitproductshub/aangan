'use client';

import Link from 'next/link';
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import type { ListingPurpose } from '@aangan/validation';
import { Button } from '../../../components/Button';
import { Badge } from '../../../components/Chip';
import { Icon, ICON } from '../../../components/icons';
import { ListFooter } from '../../../components/ListFooter';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { isHouse } from '../../../lib/house';
import { SECTION_ICON } from '../../../lib/panel-nav';
import { useMember } from '../member-context';
import { nameIn, typeIcon } from '../_property/property-types';
import { PICK } from './ApprovalsPhone';
import queue from './Approvals.module.css';
import { type Column, ControlCard, ControlTable, NameCell, Nothing, TICK, useControlTable } from './ControlTable';
import { DecideDialog, type Decision } from './ListingDialogs';
import look from './Listings.module.css';
import { ADMIN_TONE, type AdminListingLine, areaOf, fullPrice, type ListingNumbers, nameOf, SENT_STATES, stateText } from './listing-types';
import { LateChip, MemberSearch, SearchHelp } from './ListTools';
import members from './Members.module.css';
import { whenText } from './member-types';
import { TickBox } from './TickBox';
import { useTicked } from './useApprovals';
import { FIRST, type Place, useList } from './useList';
import { useRefresh } from './useRefresh';

type Show = (typeof SENT_STATES)[number] | 'REPORTED' | null;
/** What the address asks for: lines of the dashboard open the same list with their own filter. */
export interface ListingsStart {
  show: Show;
  purpose: ListingPurpose | null;
  typeId: string | null;
  areaId: string | null;
  late: boolean;
}
interface View extends ListingsStart {
  text: string;
  q: string;
  place: Place;
}
/** Coming back from one listing shows the same list (this tab, this login, this address). */
let kept: { key: string; view: View } | null = null;

const waits = (l: AdminListingLine) => l.status === 'WAITING';
/** Aangan can hide it: it is up, or would be again after one tap. */
const isUp = (l: AdminListingLine) => l.status === 'LIVE' || l.status === 'HIDDEN' || l.status === 'EXPIRED';

/** The picture of a listing in a list: its photo, else its kind. */
export const Mark = ({ listing: l, size = 20 }: { listing: Pick<AdminListingLine, 'cover' | 'typeId' | 'form'>; size?: number }) => (l.cover ? <img src={l.cover} alt="" loading="lazy" className={look.photo} /> : <Icon path={typeIcon(l.typeId, l.form)} size={size} />);

/**
 * Super Admin > Listings (P1 Listing; Phase 3.4): the approval queue and every property of the members. A computer has a
 * table, a phone lines of one card; the photos and the decision are on the page of the listing.
 */
export function ListingsScreen({ start }: { start: ListingsStart }) {
  const { messages, locale } = usePreferences();
  const t = messages.listings;
  const wide = useControlTable();
  const { id: me, role, rights } = useMember();
  const decides = role === 'SUPER_ADMIN' || rights?.includes('listings.approve') === true;
  // Super Admin gets it with "Master control" (Part 10).
  const hides = role === 'STAFF' && rights?.includes('listings.status') === true;
  const key = `${me} ${JSON.stringify(start)}`;
  const [view, setView] = useState<View>(() => (kept?.key === key ? kept.view : { ...start, text: '', q: '', place: FIRST }));
  useEffect(() => {
    kept = { key, view };
  }, [key, view]);
  const change = (next: Partial<View>) => setView((v) => ({ ...v, place: FIRST, ...next }));
  const [numbers, setNumbers] = useState<ListingNumbers | null>(null);
  const loadNumbers = useCallback(async () => {
    const res = await api<ListingNumbers>('/admin/listings/numbers');
    if (res.ok) setNumbers(res.data);
  }, []);
  useRefresh(loadNumbers);

  const { show, purpose, typeId, areaId, late, q } = view;
  const params = new URLSearchParams({ ...(show === 'REPORTED' ? { reported: '1' } : show && { status: show }), ...(purpose && { purpose }), ...(typeId && { typeId }), ...(areaId && { areaId }), ...(late && { late: '1' }), ...(q && { q }) }).toString();
  const list = useList<AdminListingLine>(`/admin/listings${params ? `?${params}` : ''}`, view.place, (place) => setView((v) => ({ ...v, place })));
  const rows = list.items ?? [];
  const [picking, setPicking] = useState(false);
  const [deciding, setDeciding] = useState<Decision | 'hide' | null>(null);
  /** Several at once: those that wait are decided, else those that are up can be hidden. */
  const together = decides && rows.some(waits) ? 'decide' : hides ? 'hide' : decides ? 'decide' : null;
  const canTick = (l: AdminListingLine) => (together === 'decide' ? waits(l) : together === 'hide' && isUp(l));
  const tick = useTicked(rows, canTick);
  const selecting = picking && tick.ready.length > 0;
  const stop = () => {
    setPicking(false);
    setDeciding(null);
    tick.clear();
  };

  const tab = (value: Show, label: string, n: number | undefined) => (
    <button key={label} type="button" aria-pressed={show === value} className={members.tab} onClick={() => change({ show: value, late: false })}>
      {label}
      {n === undefined ? null : <span className={members.tabCount}>{n}</span>}
    </button>
  );
  const tabs = (
    <div role="group" aria-label={t.how} className={members.tabs}>
      {tab(null, messages.admin.all, numbers?.total)}
      {/* Only what there is, the queue always. */}
      {SENT_STATES.filter((s) => s === 'WAITING' || s === 'LIVE' || s === show || numbers?.counts[s]).map((s) => tab(s, s === 'SOLD' ? t.soldTab : t.state[s], numbers?.counts[s]))}
      {show === 'REPORTED' || numbers?.reported ? tab('REPORTED', t.reported, numbers?.reported) : null}
    </div>
  );
  const search = <MemberSearch text={view.text} q={q} label={messages.search.title} placeholder={t.searchPh} className={wide ? look.search : undefined} onText={(text) => setView((v) => ({ ...v, text }))} onSearch={(next) => change({ q: next })} />;

  const [first] = rows;
  const chips: [string, Partial<View>][] = [];
  if (purpose) chips.push([t.purpose[purpose], { purpose: null }]);
  if (typeId) chips.push([first?.type ? nameIn(first.type, locale) : t.byType, { typeId: null }]);
  if (areaId) chips.push([areaId === 'other' ? t.otherAreas : first?.area ? nameIn(first.area, locale) : t.areas, { areaId: null }]);
  const filters =
    chips.length > 0 || late ? (
      <div className={look.chips}>
        {chips.map(([label, off]) => (
          <button key={label} type="button" className={members.cityFilter} aria-label={`${messages.admin.clear}: ${label}`} onClick={() => change(off)}>
            {label}
            <Icon path={ICON.close} size={14} strokeWidth={2.4} />
          </button>
        ))}
        {late ? <LateChip onClear={() => change({ late: false })} /> : null}
      </div>
    ) : null;

  const queueOnly = show === 'WAITING' && !q && !late;
  const empty = queueOnly ? { icon: TICK, good: true, title: t.noneWaiting, sub: t.noneWaitingSub } : { icon: SECTION_ICON.listings, title: numbers?.total === 0 ? t.noneYet : t.none, sub: numbers?.total === 0 ? undefined : t.noneSub };
  const pickButton =
    tick.ready.length > 0 && !selecting ? (
      <button type="button" className={queue.link} onClick={() => setPicking(true)}>
        <Icon path={PICK} size={18} />
        {messages.admin.select}
      </button>
    ) : null;
  const bar = selecting ? (
    <div className={queue.bar}>
      <button type="button" role="checkbox" aria-checked={tick.state} className={queue.all} onClick={tick.toggleAll}>
        <TickBox size={wide ? 20 : 24} />
        {messages.admin.selectAll}
      </button>
      <button type="button" className={queue.link} onClick={stop}>
        {messages.common.cancel}
      </button>
    </div>
  ) : null;
  const decideBar = selecting ? (
    <div className={`${queue.approveBar} ${look.decide}`}>
      <span aria-live="polite">{fill(messages.admin.selected, { n: tick.ticked.length })}</span>
      {together === 'hide' ? (
        <Button size="md" variant="outline" disabled={tick.ticked.length === 0} onClick={() => setDeciding('hide')}>
          {messages.listingHelp.steps.hide[0]}
        </Button>
      ) : (
        <>
          <Button size="md" variant="outline" disabled={tick.ticked.length === 0} onClick={() => setDeciding('reject')}>
            {messages.admin.reject}
          </Button>
          <Button size="md" disabled={tick.ticked.length === 0} onClick={() => setDeciding('approve')}>
            {messages.admin.approve}
          </Button>
        </>
      )}
    </div>
  ) : null;
  const dialog = deciding ? (
    <DecideDialog
      what={deciding}
      listings={tick.ticked}
      onClose={() => setDeciding(null)}
      onDone={() => {
        stop();
        void list.load();
        void loadNumbers();
      }}
    />
  ) : null;

  const columns: Column<AdminListingLine>[] = [
    {
      label: t.property,
      cell: (l) => (
        <div className={look.first}>
          {selecting ? (
            <button type="button" role="checkbox" aria-checked={tick.has(l)} aria-label={`${messages.admin.select}: ${nameOf(l, messages, locale)}`} className={queue.tickButton} onClick={() => tick.toggle(l)}>
              <TickBox size={20} />
            </button>
          ) : null}
          <NameCell square mark={<Mark listing={l} />} name={nameOf(l, messages, locale)} sub={areaOf(l, messages, locale)} />
        </div>
      ),
    },
    {
      label: t.owner,
      width: 230,
      cell: (l) => (
        <>
          <p className={look.strong}>{l.owner.fullName}</p>
          <p className={members.whoMail}>{isHouse(l.owner.id) ? messages.own.role : messages.panel.role[l.owner.role]}</p>
        </>
      ),
    },
    { label: t.price, width: 150, cell: (l) => <span className={look.strong}>{fullPrice(l, messages)}</span> },
    {
      label: messages.admin.status,
      width: 150,
      cell: (l) => (
        <div className={look.states}>
          <State listing={l} />
          <Reports n={l.reports} />
        </div>
      ),
    },
    { label: t.since, width: 150, cell: (l) => (l.sentAt ? whenText(messages.admin, l.sentAt) : '—') },
  ];
  if (wide) {
    return (
      <>
        <ControlCard head={tabs} right={<div className={look.right}>{pickButton}{search}</div>}>
          <SearchHelp text={view.text} />
          {filters}
          {bar}
          <ControlTable
            list={{ ...list, pager: selecting ? undefined : list.pager }}
            columns={columns}
            empty={empty}
            action={{
              label: messages.admin.action,
              width: 130,
              cell: (l) => {
                const text = waits(l) && decides ? messages.admin.review : messages.admin.view;
                return (
                  <Link href={`/app/listings/${l.id}`} prefetch={false} className={`${members.open} ${look.openLink} ${waits(l) && decides ? members.review : ''}`} aria-label={`${text}: ${nameOf(l, messages, locale)}`}>
                    {text}
                  </Link>
                );
              },
            }}
          />
          {decideBar}
        </ControlCard>
        {dialog}
      </>
    );
  }
  return (
    <div className={members.page}>
      <div className={members.panel}>
        <div className={members.tools}>
          {tabs}
          {search}
          <SearchHelp text={view.text} />
          {filters}
        </div>
        {!list.items ? (
          <div className={members.quiet}>{list.failed ? <LoadFailed onRetry={() => void list.load()} /> : <SkeletonList rows={5} label={messages.common.loading} />}</div>
        ) : rows.length === 0 ? (
          <div className={look.empty}>
            <Nothing {...empty} />
          </div>
        ) : (
          <>
            {bar ?? (
              <div className={queue.bar}>
                <p className={queue.showing}>{fill(messages.pagination.showing, { a: list.pager.from, b: list.pager.to, n: list.total })}</p>
                {pickButton}
              </div>
            )}
            <ListingLines listings={rows} select={selecting ? tick : undefined} />
            {decideBar ?? (
              <div className={members.foot}>
                <ListFooter {...list.pager} />
              </div>
            )}
          </>
        )}
      </div>
      {dialog}
    </div>
  );
}

function State({ listing: l }: { listing: AdminListingLine }) {
  return (
    <Badge tone={ADMIN_TONE[l.status]} className={look.state}>
      {stateText(l, usePreferences().messages)}
    </Badge>
  );
}

/** "Reported: 2". */
function Reports({ n }: { n: number }) {
  const t = usePreferences().messages.listings;
  return n > 0 ? (
    <Badge tone="bad" className={look.state}>
      {fill(t.reportedN, { n })}
    </Badge>
  ) : null;
}

/** Phone: picture, what and where, whose it is, the price and how it stands. The whole line opens it, or ticks it. */
export function ListingLines({ listings, select }: { listings: AdminListingLine[]; select?: { can: (l: AdminListingLine) => boolean; has: (l: AdminListingLine) => boolean; toggle: (l: AdminListingLine) => void } }) {
  const { messages, locale } = usePreferences();
  const inside = (l: AdminListingLine, end: ReactNode) => (
    <>
      <span className={`${members.avatar} ${members.square}`} aria-hidden="true">
        <Mark listing={l} size={22} />
      </span>
      <span className={members.whoText}>
        <span className={look.top}>
          <span className={members.lineName}>{nameOf(l, messages, locale)}</span>
          <State listing={l} />
        </span>
        <span className={look.where}>{areaOf(l, messages, locale)}</span>
        <span className={look.bottom}>
          <b>{fullPrice(l, messages)}</b>
          <span>{l.owner.fullName}</span>
        </span>
        <Reports n={l.reports} />
      </span>
      {end}
    </>
  );
  return (
    <ul className={members.lines}>
      {listings.map((l) => (
        <li key={l.id}>
          {!select ? (
            <Link href={`/app/listings/${l.id}`} prefetch={false} className={members.line}>
              {inside(
                l,
                <span className={members.go}>
                  <Icon path={ICON.chevronRight} size={18} strokeWidth={2.4} />
                </span>,
              )}
            </Link>
          ) : select.can(l) ? (
            <button type="button" role="checkbox" aria-checked={select.has(l)} className={`${members.line} ${members.pick}`} onClick={() => select.toggle(l)}>
              <TickBox />
              {inside(l, null)}
            </button>
          ) : (
            <div className={members.line}>
              <span className={members.noTick} />
              {inside(l, null)}
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
