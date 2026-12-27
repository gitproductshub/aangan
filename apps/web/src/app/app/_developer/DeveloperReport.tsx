'use client';

import { useCallback, useState } from 'react';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { priceText, rupees } from '../../../lib/money';
import { ADD_ICON } from '../../../lib/panel-nav';
import { type Column, ControlCard, ControlTable, Nothing, useControlTable } from '../_admin/ControlTable';
import { useRefresh } from '../_admin/useRefresh';
import reports from '../_board/Reports.module.css';
import { YearBar } from '../_board/YearBar';
import { heightOf, totalSold } from '../_builder/board-types';
import styles from '../_builder/CompanyBoard.module.css';
import { monthText, SoldBars } from '../_builder/SoldBars';
import book from '../_customers/Customers.module.css';
import { CameBar } from '../_deals/CommissionScreen';
import type { DeveloperReportData, YearCounts, YearMonth } from './board-types';

type Row = YearMonth & { id: string };
const COUNTS = ['customers', 'visits', 'INVEST', 'LAND', 'out', 'in'] as const;
const sumOf = (rows: YearCounts[]): YearCounts => ({ sold: totalSold(rows.map((r) => r.sold)), ...(Object.fromEntries(COUNTS.map((k) => [k, rows.reduce((n, r) => n + r[k], 0)])) as Record<(typeof COUNTS)[number], number>) });
/** The names of the numbers, the same in the table and in the cards. */
function useNames() {
  const { builderReport: t, partner, projectMoney } = usePreferences().messages;
  return { customers: partner.tabs.buyers, visits: t.visits, INVEST: partner.tabs.investors, LAND: partner.tabs.owners, out: projectMoney.ways.OUT, in: projectMoney.ways.IN } as const;
}

/** "Reports" of a developer (P3 Investor; Phase 7.9): a financial year month by month (sold, who asked, money), then by project. Only he gets it. */
export function DeveloperReport() {
  const { messages } = usePreferences();
  const t = messages.builderReport;
  const wide = useControlTable();
  const [asked, setAsked] = useState<number | null>(null);
  const [data, setData] = useState<DeveloperReportData | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    const res = await api<DeveloperReportData>(`/developer/reports${asked === null ? '' : `?year=${asked}`}`);
    setFailed(!res.ok);
    if (res.ok) setData(res.data);
  }, [asked]);
  useRefresh(load);
  if (!data) return <div className={reports.page}>{failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={4} label={messages.common.loading} />}</div>;
  const total = sumOf(data.months);
  return (
    <div className={reports.page}>
      <YearBar data={data} onPick={setAsked} />
      {total.sold.n + COUNTS.reduce((n, k) => n + total[k], 0) === 0 ? (
        <div className={`${book.card} ${reports.nothing}`}>
          <Nothing icon={ADD_ICON.deal} title={t.none} sub={messages.developerHome.noYear} />
        </div>
      ) : (
        <>
          {wide ? <ByMonth months={data.months} total={total} /> : <OnPhone key={data.year} months={data.months} total={total} />}
          <ByProject projects={data.projects} />
        </>
      )}
      <p className={reports.record}>{messages.projectMoney.record}</p>
    </div>
  );
}

function ByMonth({ months, total }: { months: YearMonth[]; total: YearCounts }) {
  const { messages } = usePreferences();
  const { builderReport: t, brokerReport: words, builderHome, site } = messages;
  const names = useNames();
  const height = heightOf(months.map((m) => m.sold));
  const highest = Math.max(1, ...months.map((m) => height(m.sold)));
  const zero = <span className={reports.zero}>–</span>;
  const shown = (row: Row, value: number, text: string | number, title?: string) => (value === 0 ? zero : row.id === 'total' ? <b title={title}>{text}</b> : <span title={title}>{text}</span>);
  const count = (key: 'customers' | 'visits' | 'INVEST' | 'LAND', width: number): Column<Row> => ({ label: names[key], width, cell: (row) => shown(row, row[key], row[key]) });
  const money = (key: 'out' | 'in'): Column<Row> => ({ label: names[key], width: 120, cell: (row) => shown(row, row[key], priceText(row[key], site.money), rupees(row[key])) });
  const columns: Column<Row>[] = [
    { label: words.month, width: 95, cell: (row) => <b>{row.id === 'total' ? words.total : monthText(row.month)}</b> },
    {
      label: t.value,
      cell: (row) => (
        <span className={reports.earned}>
          {shown(row, row.sold.value, priceText(row.sold.value, site.money), rupees(row.sold.value))}
          {row.id === 'total' ? null : <CameBar received={height(row.sold)} total={highest} />}
        </span>
      ),
    },
    { label: messages.project.states.SOLD, width: 80, cell: (row) => shown(row, row.sold.n, row.sold.n, row.sold.noPrice > 0 ? fill(builderHome.noPrice, { n: row.sold.noPrice }) : undefined) },
    count('customers', 90),
    count('visits', 90),
    count('INVEST', 100),
    count('LAND', 120),
    money('out'),
    money('in'),
  ];
  return (
    <ControlCard head={<h2 className={reports.title}>{messages.developerHome.byMonth}</h2>}>
      <ControlTable list={{ items: [...months.map((m) => ({ ...m, id: m.month })), { ...total, id: 'total', month: '' }], failed: false, load: () => undefined }} columns={columns} empty={{ icon: ADD_ICON.deal, title: t.none }} />
    </ControlCard>
  );
}

/** A phone shows what was sold as columns; a tap on one shows only that month in all the cards, a second tap the whole year again. */
function OnPhone({ months, total }: { months: YearMonth[]; total: YearCounts }) {
  const { messages } = usePreferences();
  const { builderReport: t, brokerReport: words, builderHome, developerHome, site } = messages;
  const names = useNames();
  const [chosen, setChosen] = useState<string | null>(null);
  const month = months.find((m) => m.month === chosen);
  const shown: YearCounts = month ?? total;
  const { n, value, noPrice } = shown.sold;
  const when = month ? monthText(month.month) : words.whole;
  const left = shown.in - shown.out;
  const cells = (rows: (readonly [string, number | string])[]) =>
    rows.map(([name, text]) => (
      <div key={name}>
        <dt>{name}</dt>
        <dd>{text}</dd>
      </div>
    ));
  return (
    <>
      <section className={`${book.card} ${reports.sum}`} aria-label={t.value}>
        <p className={reports.sumTop}>
          {value > 0 ? t.value : t.units}
          <span>{when}</span>
        </p>
        <p className={reports.amount}>{value > 0 ? priceText(value, site.money) : n}</p>
        <SoldBars months={months.map((m) => ({ month: m.month, ...m.sold }))} chosen={chosen} onPick={setChosen} />
        <p className={reports.tap}>{noPrice > 0 && value > 0 ? fill(builderHome.noPrice, { n: noPrice }) : words.tap}</p>
      </section>
      <dl className={`${book.card} ${styles.threeCounts}`}>{cells([[messages.project.states.SOLD, n], [names.customers, shown.customers], [names.visits, shown.visits]])}</dl>
      <dl className={`${book.card} ${styles.threeCounts}`} data-two="">
        {cells([[names.INVEST, shown.INVEST], [names.LAND, shown.LAND]])}
      </dl>
      <section className={`${book.card} ${reports.sum}`} aria-label={developerHome.money}>
        <p className={reports.sumTop}>
          {developerHome.money}
          <span>{when}</span>
        </p>
        <dl className={styles.moneyLines}>
          {cells([[names.out, rupees(shown.out)], [names.in, rupees(shown.in)], [left < 0 ? messages.projectMoney.short : messages.projectMoney.left, rupees(Math.abs(left))]])}
        </dl>
      </section>
    </>
  );
}

function ByProject({ projects }: { projects: DeveloperReportData['projects'] }) {
  const { messages } = usePreferences();
  const { builderReport: t, builderHome, developerHome, project, site } = messages;
  const names = useNames();
  const short = (n: number) => priceText(n, site.money);
  if (projects.length === 0) return null;
  return (
    <section className={book.card} aria-label={t.byProject}>
      <h2 className={reports.head}>{t.byProject}</h2>
      <ul className={styles.lines}>
        {projects.map((p) => (
          <li key={p.id} className={styles.line}>
            <span className={styles.lineText}>
              <b>{p.name ?? project.noName}</b>
              <small>{fill(developerHome.line, { b: p.customers, v: p.visits, i: p.INVEST })}</small>
              {p.out + p.in > 0 ? <small>{[p.out > 0 ? `${names.out}: ${short(p.out)}` : null, p.in > 0 ? `${names.in}: ${short(p.in)}` : null].filter(Boolean).join(' · ')}</small> : null}
            </span>
            <span className={styles.lineSum}>
              <b>{fill(builderHome.nSold, { n: p.sold.n })}</b>
              {p.sold.value > 0 ? <small>{short(p.sold.value)}</small> : null}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
