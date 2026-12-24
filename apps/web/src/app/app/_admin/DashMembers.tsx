'use client';

import Link from 'next/link';
import { useCallback, useRef, useState } from 'react';
import { Icon, ICON } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { addDays, dayDate, todayDay } from '../../../lib/date';
import { FromTo, type Range, type View } from './Calendar';
import styles from './Dashboard.module.css';
import { type DashboardData, percent } from './dashboard-types';
import { DashCard, Seg } from './DashParts';
import { CALENDAR, pickerTitle } from './DashTop';
import { JoinedChart } from './JoinedChart';
import { MEMBER_ROLES } from './member-types';
import { PopCard } from './PopCard';
import { useRefresh } from './useRefresh';

interface Joined {
  by: 'day' | 'month';
  days: { day: string; members: number }[];
}

/** New members: the last 7 days, or the days chosen with "From - To" (photos 1, 2 and 7). */
export function DashJoined({ data, wide }: { data: DashboardData | null; wide: boolean }) {
  const { messages } = usePreferences();
  const t = messages.dash;
  const button = useRef<HTMLButtonElement>(null);
  const [chosen, setChosen] = useState<Range | null>(null);
  const [answer, setAnswer] = useState<{ range: Range; joined: Joined } | null>(null);
  const [failed, setFailed] = useState(false);
  const [picking, setPicking] = useState<{ view: View; begun: boolean } | null>(null);
  const load = useCallback(async () => {
    if (!chosen) return;
    const res = await api<Joined>(`/admin/dashboard/joined?from=${chosen.from}&to=${chosen.to}`);
    setFailed(!res.ok);
    if (res.ok) setAnswer({ range: chosen, joined: res.data });
  }, [chosen]);
  useRefresh(load);
  const today = todayDay();
  const range = chosen ?? { from: addDays(today, -6), to: today };
  const joined: Joined | null = chosen ? (answer?.range === chosen ? answer.joined : null) : data ? { by: 'day', days: data.joined.slice(-7) } : null;
  const total = joined?.days.reduce((n, d) => n + d.members, 0) ?? 0;
  const close = useCallback(() => setPicking(null), []);
  const show = (to: Range | null) => {
    setFailed(false);
    setChosen(to);
    close();
  };
  const choice = (
    <button ref={button} type="button" className={wide ? styles.range : `${styles.range} ${styles.rangeFull}`} aria-label={`${t.chooseDates}: ${dayDate(range.from)} – ${dayDate(range.to)}`} aria-expanded={picking !== null} onClick={() => setPicking({ view: 'days', begun: false })}>
      <span className={styles.rangeIcon}>
        <Icon path={CALENDAR} size={wide ? 14 : 17} />
      </span>
      <span className={styles.rangeText}>
        {dayDate(range.from)} – {dayDate(range.to)}
      </span>
      <Icon path={ICON.chevronDown} size={14} />
    </button>
  );
  return (
    <DashCard
      third
      title={t.newMembers}
      sub={
        <Link href="/app/members?all=1" prefetch={false} className={styles.subLink}>
          {fill(t.joined, { n: joined ? total : '–' })}
          <Icon path={ICON.chevronRight} size={13} strokeWidth={2.4} />
        </Link>
      }
      side={wide ? choice : undefined}
    >
      {wide ? null : choice}
      {joined ? <JoinedChart days={joined.days} by={joined.by} label={t.chart} /> : failed ? <LoadFailed onRetry={() => void load()} /> : <div className={styles.chart} />}
      {picking ? (
        <PopCard title={pickerTitle(t, picking.view, true)} head={!wide} wide={wide} anchor={button} side="right" begun={picking.begun} onClose={close}>
          <FromTo range={range} view={picking.view} onView={(view) => setPicking({ ...picking, view })} onBegin={() => setPicking({ ...picking, begun: true })} onShow={show} onClear={() => show(null)} />
        </PopCard>
      ) : null}
    </DashCard>
  );
}

interface Bar {
  key: string;
  label: string;
  n: number;
  /** Where a tap goes; without it the line shows the other cities, or is only a number. */
  href?: string;
  more?: boolean;
}
/** Cities at first; the rest opens in the same card. */
const CITIES = 4;

/** Who the members are: by role, by city, and how the demos stand. A line opens those members. */
export function DashMembers({ data: d, wide }: { data: DashboardData | null; wide: boolean }) {
  const { messages } = usePreferences();
  const t = messages.dash;
  const [by, setBy] = useState<'role' | 'city' | 'demo'>('role');
  const [allCities, setAllCities] = useState(false);
  const demos = d ? d.demo.running + d.demo.ended : 0;
  const total = by === 'demo' ? demos : (d?.total ?? 0);
  const bars = (data: DashboardData): Bar[] => {
    if (by === 'role') return MEMBER_ROLES.map((r) => ({ key: r, label: messages.panel.role[r], n: data.roles[r], href: `/app/members?role=${r}` }));
    if (by === 'demo') {
      const list = (show: 'running' | 'ending' | 'ended') => ({ key: show, label: messages.demo[show], n: data.demo[show], href: `/app/settings/demo?show=${show}` });
      return [list('running'), list('ending'), list('ended')];
    }
    // One city more needs no "Other cities" line.
    const few = !allCities && data.cities.length > CITIES + 1;
    const shown = few ? data.cities.slice(0, CITIES) : data.cities;
    const rest = data.total - shown.reduce((n, c) => n + c.members, 0);
    return [
      ...shown.map((c) => ({ key: c.city, label: c.city, n: c.members, href: `/app/members?city=${encodeURIComponent(c.city)}` })),
      ...(rest > 0 ? [{ key: 'other', label: t.otherCities, n: rest, more: few }] : []),
    ];
  };
  const rows = d ? bars(d) : null;
  const most = Math.max(1, ...(rows ?? []).map((r) => r.n));
  const tabs = (
    <Seg
      label={t.members}
      full={!wide}
      value={by}
      onChange={setBy}
      options={[
        { value: 'role', label: messages.admin.role },
        { value: 'city', label: messages.admin.city },
        { value: 'demo', label: messages.admin.demoLabel },
      ]}
    />
  );
  return (
    <DashCard third title={t.members} sub={fill(by === 'demo' ? t.demos : t.inTotal, { n: d ? total : '–' })} side={wide ? tabs : undefined}>
      {wide ? null : tabs}
      {!rows ? (
        <SkeletonList rows={4} label={messages.common.loading} />
      ) : (
        <ul className={styles.bars}>
          {rows.map((r) => {
            const inside = (
              <>
                <span className={styles.barTop}>
                  <span className={styles.barName}>{r.label}</span>
                  <b>{r.n}</b>
                  <span className={styles.barShare}>{percent(r.n, total)}%</span>
                  {r.href || r.more ? <Icon path={r.more ? ICON.chevronDown : ICON.chevronRight} size={14} /> : <span className={styles.barNone} />}
                </span>
                <span className={styles.track}>
                  <span style={{ width: `${(r.n / most) * 100}%` }} />
                </span>
              </>
            );
            return (
              <li key={r.key}>
                {r.href ? (
                  <Link href={r.href} prefetch={false} className={styles.bar}>
                    {inside}
                  </Link>
                ) : r.more ? (
                  <button type="button" className={styles.bar} onClick={() => setAllCities(true)}>
                    {inside}
                  </button>
                ) : (
                  <div className={styles.bar}>{inside}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </DashCard>
  );
}
