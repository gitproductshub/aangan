'use client';

import { LISTING_PURPOSES, type ListingPurpose } from '@aangan/validation';
import Link from 'next/link';
import { type ReactNode, useCallback, useState } from 'react';
import { Badge } from '../../../components/Chip';
import { Icon, ICON } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { SECTION_ICON } from '../../../lib/panel-nav';
import { useMember } from '../member-context';
import { FLAG } from '../_help/ReportPart';
import { nameIn, typeIcon } from '../_property/property-types';
import { Nothing, TICK } from './ControlTable';
import dash from './Dashboard.module.css';
import { percent } from './dashboard-types';
import { Seg, ViewAll } from './DashParts';
import styles from './Listings.module.css';
import { ADMIN_TONE, areaOf, fullPrice, type ListingNumbers, nameOf, stateText } from './listing-types';
import { waitedText } from './member-types';
import { CLOCK } from './MembersTop';
import { useRefresh } from './useRefresh';

const OVER = 'M4 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM16 3v4M8 3v4M4 11h16M10 14l4 4M14 14l-4 4';
/** The five newest fit beside the areas; on a phone four are enough. */
const ON_PHONE = 4;
/** Coming back to Home shows the last numbers at once (this tab, this login only). */
let kept: { adminId: string; data: ListingNumbers } | null = null;

/**
 * The Listings card of Home (design-reference/superadmin-dashboard, photos 1 and 5; Phase 3.4): how many are Live, wait or are
 * over; by type, by area, and the newest. "Reported" = members said that something is wrong (Phase 3.8).
 */
export function DashListings({ wide }: { wide: boolean }) {
  const { messages, locale } = usePreferences();
  const t = messages.listings;
  const adminId = useMember().id;
  const [purpose, setPurpose] = useState<ListingPurpose | null>(null);
  const [data, setData] = useState(() => (kept?.adminId === adminId ? kept.data : null));
  const [failed, setFailed] = useState(false);
  const [part, setPart] = useState<'newest' | 'type' | 'area'>('newest');
  const load = useCallback(async () => {
    const res = await api<ListingNumbers>(`/admin/listings/numbers${purpose ? `?purpose=${purpose}` : ''}`);
    setFailed(!res.ok);
    if (!res.ok) return;
    if (!purpose) kept = { adminId, data: res.data };
    setData(res.data);
  }, [adminId, purpose]);
  useRefresh(load);
  const to = (query: Record<string, string>) => `/app/listings?${new URLSearchParams({ ...query, ...(purpose && { purpose }) })}`;
  const d = data;
  const kinds = d ? LISTING_PURPOSES.filter((p) => d.purposes[p] > 0) : [];
  const tabs =
    d && kinds.length > 1 ? (
      <Seg
        full={!wide}
        label={t.title}
        value={purpose ?? 'ALL'}
        onChange={(v) => setPurpose(v === 'ALL' ? null : v)}
        options={[{ value: 'ALL' as ListingPurpose | 'ALL', label: messages.admin.all, count: kinds.reduce((n, p) => n + d.purposes[p], 0) }, ...kinds.map((p) => ({ value: p, label: t.purpose[p], count: d.purposes[p] }))]}
      />
    ) : null;

  let body: ReactNode;
  if (!d) body = failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={4} label={messages.common.loading} />;
  else if (d.total === 0) body = <Nothing icon={SECTION_ICON.listings} title={t.noneYet} />;
  else {
    const box = (tone: string | undefined, icon: string, show: 'LIVE' | 'WAITING' | 'EXPIRED' | 'REPORTED', label: ReactNode, sub: string) => (
      <Link href={to({ show })} prefetch={false} className={`${styles.box} ${tone}`}>
        <span className={styles.tile}>
          <Icon path={icon} size={20} strokeWidth={2} />
        </span>
        <span className={styles.boxText}>
          <b>{show === 'REPORTED' ? d.reported : d.counts[show]}</b>
          <span className={styles.boxLabel}>{label}</span>
          <span className={styles.boxSub}>{sub}</span>
        </span>
        <Icon path={ICON.chevronRight} size={15} strokeWidth={2.2} />
      </Link>
    );
    const live = d.counts.LIVE;
    const most = Math.max(1, d.otherTypes, ...d.types.map((x) => x.n));
    const nothing = <p className={dash.none}>{t.noLive}</p>;
    const bar = (label: string, n: number, href?: string) => {
      const inside = (
        <>
          <span className={dash.barTop}>
            <span className={dash.barName}>{label}</span>
            <b>{n}</b>
            <span className={dash.barShare}>{percent(n, live)}%</span>
            {href ? <Icon path={ICON.chevronRight} size={14} /> : <span className={dash.barNone} />}
          </span>
          <span className={dash.track}>
            <span style={{ width: `${(n / most) * 100}%` }} />
          </span>
        </>
      );
      return <li key={label}>{href ? <Link href={href} prefetch={false} className={dash.bar}>{inside}</Link> : <div className={dash.bar}>{inside}</div>}</li>;
    };
    const area = (mark: string, label: string, n: number, id: string, rest = false) => (
      <li key={id}>
        <Link href={to({ show: 'LIVE', area: id })} prefetch={false} className={rest ? `${styles.area} ${styles.rest}` : styles.area}>
          <span className={styles.number}>{mark}</span>
          <span className={styles.areaName}>{label}</span>
          <b>{n}</b>
          <Icon path={ICON.chevronRight} size={14} />
        </Link>
      </li>
    );
    const parts = {
      type:
        live === 0 ? (
          nothing
        ) : (
          <ul className={dash.bars}>
            {d.types.map((x) => bar(nameIn(x.name, locale), x.n, to({ show: 'LIVE', type: x.id })))}
            {d.otherTypes > 0 ? bar(t.otherTypes, d.otherTypes) : null}
          </ul>
        ),
      area:
        live === 0 ? (
          nothing
        ) : (
          <ul className={styles.list}>
            {d.areas.map((x, i) => area(String(i + 1), nameIn(x.name, locale), x.n, x.id))}
            {d.otherAreas > 0 ? area('+', t.otherAreas, d.otherAreas, 'other', true) : null}
          </ul>
        ),
      newest: (
        <ul className={styles.list}>
          {d.newest.slice(0, wide ? undefined : ON_PHONE).map((l) => (
            <li key={l.id}>
              <Link href={`/app/listings/${l.id}`} prefetch={false} className={styles.new}>
                <span className={styles.kind} data-form={l.form ?? 'OTHER'} aria-hidden="true">
                  <Icon path={typeIcon(l.typeId, l.form)} size={20} strokeWidth={1.8} />
                </span>
                <span className={styles.newText}>
                  <span className={styles.newName}>{nameOf(l, messages, locale)}</span>
                  <span className={styles.newArea}>{areaOf(l, messages, locale)}</span>
                </span>
                <span className={styles.newEnd}>
                  {fullPrice(l, messages)}
                  <Badge tone={ADMIN_TONE[l.status]} className={styles.state}>
                    {stateText(l, messages)}
                  </Badge>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ),
    };
    body = (
      <>
        <div className={styles.boxes}>
          {box(styles.live, TICK, 'LIVE', t.state.LIVE, fill(t.fresh, { n: d.fresh }))}
          {box(styles.waits, CLOCK, 'WAITING', wide ? (
              <>
                <span className={styles.short}>{t.state.WAITING}</span>
                <span className={styles.long4}>{t.waitingLong}</span>
              </>
            ) : (
              t.state.WAITING
            ), d.oldestWaitingAt ? fill(messages.dash.oldestIs, { t: waitedText(d.oldestWaitingAt, locale) }) : t.noneWaiting)}
          {box(styles.over, OVER, 'EXPIRED', t.state.EXPIRED, t.renewable)}
          {box(styles.reported, FLAG, 'REPORTED', t.reported, t.reportedSub)}
        </div>
        {wide ? (
          <div className={styles.thirds}>
            {(
              [
                [t.byType, parts.type],
                [t.areas, parts.area],
                [t.newest, parts.newest],
              ] as const
            ).map(([title, inside]) => (
              <div key={title} className={styles.parts}>
                <h3 className={styles.partTitle}>{title}</h3>
                {inside}
              </div>
            ))}
          </div>
        ) : (
          <>
            <Seg
              full
              label={t.title}
              value={part}
              onChange={setPart}
              options={[
                { value: 'newest', label: t.newestShort },
                { value: 'type', label: t.byType },
                { value: 'area', label: t.areas },
              ]}
            />
            {parts[part]}
          </>
        )}
      </>
    );
  }
  const head = (
    <>
      <div className={dash.titles}>
        <h2 className={dash.title}>{t.title}</h2>
        {d ? <p className={dash.sub}>{fill(t.liveNow, { n: d.counts.LIVE, m: d.total })}</p> : null}
      </div>
      {wide ? tabs : null}
      <ViewAll href="/app/listings" text={messages.dash.viewAll} label={t.allLink} />
    </>
  );
  return (
    <section className={wide ? `${dash.card} ${dash.tableCard}` : dash.card}>
      <div className={wide ? dash.tableHead : dash.head}>{head}</div>
      {wide ? null : tabs}
      {body}
    </section>
  );
}
