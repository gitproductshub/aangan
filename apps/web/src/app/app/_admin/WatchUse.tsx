'use client';

import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { Icon } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { OptionGroup } from '../../../components/OptionGroup';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { dateText, dayDate, timeText } from '../../../lib/date';
import { initials } from '../../../lib/panel-nav';
import { ControlLines } from './ControlLines';
import lines from './ControlLines.module.css';
import { ControlCard, ControlTable, NameCell, RowButton, useControlTable } from './ControlTable';
import control from './ControlTable.module.css';
import { Fact, InfoCard } from './InfoCard';
import { useRefresh } from './useRefresh';
import styles from './Watch.module.css';
import { areaText, countText, sizeText, type UseOne, type UseRow } from './watch-types';

const CHART = 'M4 20V10M10 20V4M16 20v-7M22 20H2';
const PEOPLE = 'M9 11a3.5 3.5 0 1 0 0-7a3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14.5a6.5 6.5 0 0 1 3.5 5.5';
type Days = '1' | '7' | '30';
type Row = UseRow & { id: string };
const withId = (row: UseRow): Row => ({ ...row, id: row.route ?? row.member?.id ?? 'visitors' });

/** API Usage Monitor (P1 Security: "kaun, kab, kaunsi API, kitni baar"): the busiest members, or the busiest parts of Aangan; a tap shows the other side. */
export function WatchUse({ tabs }: { tabs: ReactNode }) {
  const { messages, locale } = usePreferences();
  const t = messages.watch;
  const wide = useControlTable();
  const [by, setBy] = useState<'member' | 'route'>('member');
  const [days, setDays] = useState<Days>('1');
  const [rows, setRows] = useState<{ of: string; items: Row[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const [shown, setShown] = useState<Row | null>(null);
  const path = `/admin/watch/use?by=${by}&days=${days}`;
  const load = useCallback(async () => {
    const res = await api<UseRow[]>(path);
    setFailed(!res.ok);
    if (res.ok) setRows({ of: path, items: res.data.map(withId) });
  }, [path]);
  useRefresh(load);
  const list = { items: rows?.of === path ? rows.items : null, failed, load };
  const name = (row: UseRow) => (row.route !== undefined ? areaText(messages, row.route) : (row.member?.fullName ?? t.visitors));
  const sub = (row: UseRow) => (row.route !== undefined ? <code className={styles.route}>{row.route}</code> : row.member ? messages.panel.role[row.member.role] : null);
  const mark = (row: UseRow) => (row.member ? initials(row.member.fullName) : <Icon path={row.route !== undefined ? CHART : PEOPLE} size={20} strokeWidth={1.9} />);
  const when = (iso: string) => `${dateText(iso)}, ${timeText(iso)}`;
  const empty = { icon: CHART, title: t.noUse, sub: t.noUseSub };
  const chosen = (
    <>
      <OptionGroup look={wide ? 'compact' : undefined} label={t.byMember} value={by} onChange={setBy} options={[{ value: 'member', label: t.byMember }, { value: 'route', label: t.byRoute }]} />
      <OptionGroup look={wide ? 'compact' : undefined} label={t.period} value={days} onChange={setDays} options={(['1', '7', '30'] as const).map((value) => ({ value, label: t.days[value] }))} />
    </>
  );
  const card = shown ? <UseCard row={shown} days={days} name={name(shown)} mark={mark(shown)} sub={sub(shown)} onClose={() => setShown(null)} /> : null;
  if (wide) {
    return (
      <>
        <ControlCard head={tabs} right={<div className={styles.choose}>{chosen}</div>}>
          <ControlTable
            list={list}
            empty={empty}
            columns={[
              { label: by === 'member' ? t.byMember : t.byRoute, cell: (r) => <NameCell square={r.member === undefined || r.member === null} mark={mark(r)} name={name(r)} sub={sub(r)} /> },
              { label: t.count, width: 130, cell: (r) => <b>{countText(r.count, locale)}</b> },
              { label: t.refused, width: 120, cell: (r) => <span className={control.other}>{countText(r.refused, locale)}</span> },
              { label: t.data, width: 120, cell: (r) => <span className={control.other}>{sizeText(r.bytes)}</span> },
              { label: t.speed, width: 110, cell: (r) => <span className={control.other}>{fill(t.ms, { n: countText(r.ms, locale) })}</span> },
              { label: t.lastAt, width: 190, cell: (r) => <span className={control.date}>{when(r.lastAt)}</span> },
            ]}
            action={{ label: messages.admin.action, width: 110, cell: (r) => <RowButton text={messages.admin.view} name={r.route ?? name(r)} onClick={() => setShown(r)} /> }}
          />
          {list.items?.length ? <p className={styles.foot}>{t.busiest}</p> : null}
        </ControlCard>
        {card}
      </>
    );
  }
  return (
    <>
      <div className={styles.chooseLow}>{chosen}</div>
      <ControlLines
        list={list}
        empty={empty}
        onOpen={setShown}
        line={(r) => ({ mark: mark(r), name: name(r), badge: { tone: 'off', text: countText(r.count, locale) }, sub: sub(r) ? <p className={lines.small}>{sub(r)}</p> : undefined })}
      />
      {list.items?.length ? <p className={styles.own}>{t.busiest}</p> : null}
      {card}
    </>
  );
}

function UseCard({ row, days, name, mark, sub, onClose }: { row: Row; days: Days; name: string; mark: ReactNode; sub: ReactNode; onClose: () => void }) {
  const { messages, locale } = usePreferences();
  const t = messages.watch;
  const [one, setOne] = useState<UseOne | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    const of = row.route !== undefined ? `&route=${encodeURIComponent(row.route)}` : row.member ? `&member=${row.member.id}` : '';
    const res = await api<UseOne>(`/admin/watch/use/one?days=${days}${of}`);
    setFailed(!res.ok);
    if (res.ok) setOne(res.data);
  }, [row, days]);
  useEffect(() => void load(), [load]);
  const most = Math.max(1, ...(one?.rows.map((r) => r.count) ?? []));
  return (
    <InfoCard
      mark={mark}
      name={name}
      under={<span className={lines.small}>{sub}</span>}
      facts={
        <>
          <Fact label={t.period}>{t.days[days]}</Fact>
          <Fact label={t.count}>{countText(row.count, locale)}</Fact>
          <Fact label={t.refused}>{countText(row.refused, locale)}</Fact>
          <Fact label={t.data}>{sizeText(row.bytes)}</Fact>
          <Fact label={t.speed}>{fill(t.ms, { n: countText(row.ms, locale) })}</Fact>
          <Fact label={t.lastAt}>{`${dateText(row.lastAt)}, ${timeText(row.lastAt)}`}</Fact>
        </>
      }
      onClose={onClose}
    >
      {!one ? (
        failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={3} label={messages.common.loading} />
      ) : (
        <>
          <p className={styles.title}>{row.route !== undefined ? t.whoMost : t.most}</p>
          <ul className={styles.bars}>
            {one.rows.map((r) => (
              <li key={withId(r).id}>
                <span className={styles.barName}>
                  {r.route !== undefined ? areaText(messages, r.route) : (r.member?.fullName ?? t.visitors)}
                  {r.route !== undefined ? <code className={styles.route}>{r.route}</code> : null}
                </span>
                <b>{countText(r.count, locale)}</b>
                <span className={styles.bar} aria-hidden="true">
                  <span style={{ width: `${Math.max(2, (r.count / most) * 100)}%` }} />
                </span>
              </li>
            ))}
          </ul>
          {one.days.length > 1 ? (
            <>
              <p className={styles.title}>{t.perDayList}</p>
              <dl className={styles.days}>
                {one.days.map((d) => (
                  <Fact key={d.day} label={dayDate(d.day)}>
                    {countText(d.count, locale)}
                  </Fact>
                ))}
              </dl>
            </>
          ) : null}
        </>
      )}
    </InfoCard>
  );
}
