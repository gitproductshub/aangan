'use client';

import Link from 'next/link';
import { useCallback, useState } from 'react';
import { Icon, ICON } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { priceText } from '../../../lib/money';
import { ADD_ICON } from '../../../lib/panel-nav';
import { type Column, ControlCard, ControlTable, Nothing, useControlTable } from '../_admin/ControlTable';
import { useRefresh } from '../_admin/useRefresh';
import reports from '../_board/Reports.module.css';
import { YearBar } from '../_board/YearBar';
import book from '../_customers/Customers.module.css';
import { CameBar } from '../_deals/CommissionScreen';
import { useMember } from '../member-context';
import { type CompanyReportData, type Counts, heightOf, type MonthCounts, totalSold } from './board-types';
import styles from './CompanyBoard.module.css';
import { monthText, SoldBars } from './SoldBars';

type Row = MonthCounts & { id: string };
const sumOf = (rows: Counts[]): Counts => ({ sold: totalSold(rows.map((r) => r.sold)), customers: rows.reduce((n, r) => n + r.customers, 0), visits: rows.reduce((n, r) => n + r.visits, 0) });

/** "Sales report" of a builder's company (P2; Phase 6.9): a financial year month by month, then by project and by person. The owner and a manager see it. */
export function CompanyReport() {
  const { messages } = usePreferences();
  const t = messages.builderReport;
  const { team } = useMember();
  const wide = useControlTable();
  const [asked, setAsked] = useState<number | null>(null);
  const [data, setData] = useState<CompanyReportData | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    const res = await api<CompanyReportData>(`/builder/reports${asked === null ? '' : `?year=${asked}`}`);
    setFailed(!res.ok);
    if (res.ok) setData(res.data);
  }, [asked]);
  useRefresh(load);
  if (!data) return <div className={reports.page}>{failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={4} label={messages.common.loading} />}</div>;
  const total = sumOf(data.months);
  return (
    <div className={reports.page}>
      <YearBar data={data} onPick={setAsked} />
      {total.sold.n + total.customers + total.visits === 0 ? (
        <div className={`${book.card} ${reports.nothing}`}>
          <Nothing icon={ADD_ICON.deal} title={t.none} sub={t.noneSub} />
        </div>
      ) : (
        <>
          {wide ? <ByMonth months={data.months} total={total} /> : <OnPhone key={data.year} months={data.months} total={total} />}
          <div className={styles.two}>
            <div className={styles.column}>
              <Lines title={t.byProject} rows={data.projects.map((p) => ({ ...p, name: p.name ?? messages.project.noName, sub: null }))} />
              <From from={data.from} brokers={!team} />
            </div>
            <Lines title={t.byPerson} rows={data.people.map((p) => ({ ...p, id: p.id ?? 'nobody', name: p.name ?? t.nobody, sub: p.role === null ? t.nobodySub : p.role === 'OWNER' ? messages.lead.owner : messages.myTeam.roles[p.role] }))} />
          </div>
        </>
      )}
      <p className={reports.record}>{t.record}</p>
    </div>
  );
}

/** A computer has room for the whole year: a line for every month, the sum at the end. */
function ByMonth({ months, total }: { months: MonthCounts[]; total: Counts }) {
  const { messages } = usePreferences();
  const { builderReport: t, brokerReport: words, builderHome } = messages;
  const height = heightOf(months.map((m) => m.sold));
  const highest = Math.max(1, ...months.map((m) => height(m.sold)));
  const strong = (row: Row, n: number) => (row.id === 'total' ? <b>{n}</b> : n === 0 ? <span className={reports.zero}>0</span> : n);
  const columns: Column<Row>[] = [
    { label: words.month, width: 110, cell: (row) => <b>{row.id === 'total' ? words.total : monthText(row.month)}</b> },
    {
      label: t.value,
      cell: (row) => (
        <span className={reports.earned}>
          {row.sold.value > 0 ? row.id === 'total' ? <b>{priceText(row.sold.value, messages.site.money)}</b> : priceText(row.sold.value, messages.site.money) : <span className={reports.zero}>–</span>}
          {row.id === 'total' ? null : <CameBar received={height(row.sold)} total={highest} />}
        </span>
      ),
    },
    {
      label: t.units,
      width: 240,
      cell: (row) => (
        <span className={reports.deal}>
          {strong(row, row.sold.n)}
          {row.sold.noPrice > 0 ? <small>{fill(builderHome.noPrice, { n: row.sold.noPrice })}</small> : null}
        </span>
      ),
    },
    { label: t.customers, width: 150, cell: (row) => strong(row, row.customers) },
    { label: t.visits, width: 120, cell: (row) => strong(row, row.visits) },
  ];
  return (
    <ControlCard head={<h2 className={reports.title}>{`${t.units}: ${total.sold.n}`}</h2>}>
      <ControlTable list={{ items: [...months.map((m) => ({ ...m, id: m.month })), { ...total, id: 'total', month: '' }], failed: false, load: () => undefined }} columns={columns} empty={{ icon: ADD_ICON.deal, title: t.none }} />
    </ControlCard>
  );
}

/** A phone shows what was sold as columns; a tap on one shows only that month below, a second tap the whole year again. */
function OnPhone({ months, total }: { months: MonthCounts[]; total: Counts }) {
  const { messages } = usePreferences();
  const { builderReport: t, brokerReport: words, builderHome } = messages;
  const [chosen, setChosen] = useState<string | null>(null);
  const shown = months.find((m) => m.month === chosen) ?? total;
  const { n, value, noPrice } = shown.sold;
  return (
    <>
      <section className={`${book.card} ${reports.sum}`} aria-label={t.value}>
        <p className={reports.sumTop}>
          {value > 0 ? t.value : t.units}
          <span>{shown === total ? words.whole : monthText((shown as MonthCounts).month)}</span>
        </p>
        <p className={reports.amount}>{value > 0 ? priceText(value, messages.site.money) : n}</p>
        <SoldBars months={months.map((m) => ({ month: m.month, ...m.sold }))} chosen={chosen} onPick={setChosen} />
        <p className={reports.tap}>{noPrice > 0 && value > 0 ? fill(builderHome.noPrice, { n: noPrice }) : words.tap}</p>
      </section>
      <dl className={`${book.card} ${styles.threeCounts}`}>
        {([[t.units, n], [t.customers, shown.customers], [t.visits, shown.visits]] as const).map(([name, count]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{count}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}

function Lines({ title, rows }: { title: string; rows: ({ id: string; name: string; sub: string | null } & Counts)[] }) {
  const { messages } = usePreferences();
  const { builderReport: t, builderHome } = messages;
  if (rows.length === 0) return null;
  return (
    <section className={book.card} aria-label={title}>
      <h2 className={reports.head}>{title}</h2>
      <ul className={styles.lines}>
        {rows.map((r) => (
          <li key={r.id} className={styles.line}>
            <span className={styles.lineText}>
              <b>{r.name}</b>
              {r.sub ? <small>{r.sub}</small> : null}
              <small>{fill(t.line, { c: r.customers, v: r.visits })}</small>
            </span>
            <span className={styles.lineSum}>
              <b>{fill(builderHome.nSold, { n: r.sold.n })}</b>
              {r.sold.value > 0 ? <small>{priceText(r.sold.value, messages.site.money)}</small> : null}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

const SOURCES = ['ASKED', 'OWN', 'BROKER'] as const;
function From({ from, brokers }: { from: CompanyReportData['from']; brokers: boolean }) {
  const t = usePreferences().messages.builderReport;
  const most = Math.max(1, ...SOURCES.map((s) => from[s]));
  return (
    <section className={book.card} aria-label={t.from}>
      <h2 className={reports.head}>{t.from}</h2>
      <ul className={styles.lines}>
        {SOURCES.map((s) => (
          <li key={s} className={styles.line}>
            <span className={styles.source}>
              {t.source[s]}
              <CameBar received={from[s]} total={most} />
            </span>
            <b>{from[s]}</b>
          </li>
        ))}
      </ul>
      {brokers ? (
        <Link href="/app/brokers" className={styles.more}>
          {t.brokers}
          <Icon path={ICON.chevronRight} size={18} />
        </Link>
      ) : null}
    </section>
  );
}
