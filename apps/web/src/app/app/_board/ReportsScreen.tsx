'use client';

import { DEAL_KINDS, type DealKind } from '@aangan/validation';
import Link from 'next/link';
import { useCallback, useState } from 'react';
import { Icon, ICON } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { dayDate, monthName, todayDay } from '../../../lib/date';
import { rupees } from '../../../lib/money';
import { ADD_ICON } from '../../../lib/panel-nav';
import { AddText, type Column, ControlCard, ControlTable, Nothing, useControlTable } from '../_admin/ControlTable';
import control from '../_admin/ControlTable.module.css';
import { useRefresh } from '../_admin/useRefresh';
import book from '../_customers/Customers.module.css';
import { CameBar } from '../_deals/CommissionScreen';
import enquiry from '../_enquiry/Enquiry.module.css';
import { whatOf } from '../_enquiry/enquiry-types';
import { Picture } from '../_property/Preview';
import type { MonthFigures, ReportData } from './board-types';
import styles from './Reports.module.css';

const LEFT = 'M15 6l-6 6l6 6';
const COUNTS = ['customers', 'visits', 'enquiries', 'agreements'] as const;
type Row = MonthFigures & { id: string };

/** "12/2026" */
const monthText = (month: string): string => dayDate(month).slice(3);
const dealsOf = (m: MonthFigures): number => DEAL_KINDS.reduce((n, k) => n + m.deals[k].n, 0);
function totalOf(months: MonthFigures[]): Row {
  const sum = (of: (m: MonthFigures) => number) => months.reduce((n, m) => n + of(m), 0);
  const deals = Object.fromEntries(DEAL_KINDS.map((k) => [k, { n: sum((m) => m.deals[k].n), fee: sum((m) => m.deals[k].fee) }])) as MonthFigures['deals'];
  return { id: 'total', month: '', earned: sum((m) => m.earned), enquiries: sum((m) => m.enquiries), visits: sum((m) => m.visits), listings: sum((m) => m.listings), customers: sum((m) => m.customers), agreements: sum((m) => m.agreements), deals };
}

/** "Reports" (P4 Baaki; Phase 5.9): a financial year of the broker, month by month. A sale and a rent never stand in one sum, only their commission does. */
export function ReportsScreen() {
  const { messages } = usePreferences();
  const t = messages.brokerReport;
  const wide = useControlTable();
  const [asked, setAsked] = useState<number | null>(null);
  const [data, setData] = useState<ReportData | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    const res = await api<ReportData>(`/broker/reports${asked === null ? '' : `?year=${asked}`}`);
    setFailed(!res.ok);
    if (res.ok) setData(res.data);
  }, [asked]);
  useRefresh(load);
  if (!data) return <div className={styles.page}>{failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={4} label={messages.common.loading} />}</div>;
  const total = totalOf(data.months);
  const nothing = total.earned + dealsOf(total) + total.listings + COUNTS.reduce((n, k) => n + total[k], 0) === 0;
  return (
    <div className={styles.page}>
      <YearBar data={data} onPick={setAsked} />
      {nothing ? (
        <div className={`${book.card} ${styles.nothing}`}>
          <Nothing
            icon={ADD_ICON.deal}
            title={t.none}
            sub={t.noneSub}
            action={
              <Link href="/app/deals/add" className={control.add}>
                <AddText text={messages.deal.add} />
              </Link>
            }
          />
        </div>
      ) : wide ? (
        <ByMonth months={data.months} total={total} />
      ) : (
        <OnPhone key={data.year} months={data.months} total={total} />
      )}
      <Asked asked={data.asked} />
      <p className={styles.record}>{t.record}</p>
    </div>
  );
}

function YearBar({ data: { year, since, months }, onPick }: { data: ReportData; onPick: (year: number) => void }) {
  const t = usePreferences().messages.brokerReport;
  // The running year has no month after this one.
  const [last] = months.slice(-1);
  const running = months.length < 12 || last === undefined || last.month === `${todayDay().slice(0, 7)}-01`;
  return (
    <div className={`${book.card} ${styles.yearBar}`}>
      <button type="button" aria-label={t.prev} disabled={year <= since} onClick={() => onPick(year - 1)}>
        <Icon path={LEFT} size={20} strokeWidth={2.2} />
      </button>
      <p>
        <b>{`${year}-${String(year + 1).slice(2)}`}</b>
        <span>{fill(t.fromTo, { a: `01/04/${year}`, b: `31/03/${year + 1}` })}</span>
      </p>
      <button type="button" aria-label={t.next} disabled={running} onClick={() => onPick(year + 1)}>
        <Icon path={ICON.chevronRight} size={20} strokeWidth={2.2} />
      </button>
    </div>
  );
}

/** A computer has room for the whole year: a line for every month, the sum at the end. */
function ByMonth({ months, total }: { months: MonthFigures[]; total: Row }) {
  const { messages } = usePreferences();
  const t = messages.brokerReport;
  const highest = Math.max(1, ...months.map((m) => m.earned));
  const strong = (row: Row, text: string | number) => (row.id === 'total' ? <b>{text}</b> : text === 0 ? <span className={styles.zero}>0</span> : text);
  const kind = (k: DealKind): Column<Row> => ({
    label: messages.deal.kinds[k],
    width: 128,
    cell: (row) => (
      <span className={styles.deal}>
        {strong(row, row.deals[k].n)}
        {row.deals[k].n > 0 ? <small>{rupees(row.deals[k].fee)}</small> : null}
      </span>
    ),
  });
  const columns: Column<Row>[] = [
    { label: t.month, width: 110, cell: (row) => <b>{row.id === 'total' ? t.total : monthText(row.month)}</b> },
    {
      label: t.received,
      cell: (row) => (
        <span className={styles.earned}>
          {strong(row, rupees(row.earned))}
          {row.id === 'total' ? null : <CameBar received={row.earned} total={highest} />}
        </span>
      ),
    },
    ...DEAL_KINDS.map(kind),
    ...COUNTS.map((k): Column<Row> => ({ label: t[k], width: 118, cell: (row) => strong(row, row[k]) })),
  ];
  return (
    <ControlCard head={<h2 className={styles.title}>{`${t.closed}: ${dealsOf(total)}`}</h2>}>
      <ControlTable list={{ items: [...months.map((m) => ({ ...m, id: m.month })), total], failed: false, load: () => undefined }} columns={columns} empty={{ icon: ADD_ICON.deal, title: t.none }} />
    </ControlCard>
  );
}

/** A phone shows the commission as bars; a tap on one shows only that month below, a second tap the whole year again. */
function OnPhone({ months, total }: { months: MonthFigures[]; total: Row }) {
  const { messages, locale } = usePreferences();
  const t = messages.brokerReport;
  const [chosen, setChosen] = useState<string | null>(null);
  const shown = months.find((m) => m.month === chosen) ?? total;
  const highest = Math.max(1, ...months.map((m) => m.earned));
  const name = shown === total ? t.whole : monthText(shown.month);
  return (
    <>
      <section className={`${book.card} ${styles.sum}`} aria-label={t.received}>
        <p className={styles.sumTop}>
          {t.received}
          <span>{name}</span>
        </p>
        <p className={styles.amount}>{rupees(shown.earned)}</p>
        <div className={styles.bars}>
          {months.map((m) => (
            <button key={m.month} type="button" aria-pressed={m.month === chosen} aria-label={`${monthText(m.month)} ${rupees(m.earned)}`} onClick={() => setChosen(m.month === chosen ? null : m.month)}>
              <span className={styles.barRoom}>
                <i style={{ height: `${Math.max(3, (m.earned / highest) * 100)}%` }} />
              </span>
              {monthName(m.month, locale, months.length > 6 ? 'narrow' : 'short')}
            </button>
          ))}
        </div>
        <p className={styles.tap}>{t.tap}</p>
      </section>
      <section className={book.card} aria-label={`${t.closed}: ${name}`}>
        <h2 className={styles.head}>
          {t.closed}
          <b>{dealsOf(shown)}</b>
        </h2>
        <ul className={styles.kinds}>
          {DEAL_KINDS.map((k) => (
            <li key={k}>
              <span>
                {messages.deal.kindLong[k]}
                {shown.deals[k].n > 0 ? <small>{fill(t.feeOf, { a: rupees(shown.deals[k].fee) })}</small> : null}
              </span>
              <b>{shown.deals[k].n}</b>
            </li>
          ))}
        </ul>
      </section>
      <dl className={`${book.card} ${styles.counts}`}>
        {COUNTS.map((k) => (
          <div key={k}>
            <dt>{t[k]}</dt>
            <dd>{shown[k]}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}

function Asked({ asked }: Pick<ReportData, 'asked'>) {
  const { messages, locale } = usePreferences();
  const t = messages.brokerReport;
  if (asked.length === 0) return null;
  return (
    <section className={book.card} aria-label={t.asked}>
      <h2 className={styles.head}>{t.asked}</h2>
      <ul className={enquiry.lines}>
        {asked.map(({ property: l, n }) => (
          <li key={l.id}>
            <Link href={`/app/enquiries?property=${l.id}`} className={enquiry.line}>
              <span className={enquiry.shot} aria-hidden="true">
                <Picture listing={l} />
              </span>
              <span className={enquiry.lineText}>
                <span className={enquiry.lineTop}>
                  <b>{whatOf(l, messages, locale)}</b>
                </span>
                <span className={enquiry.lineSub}>{fill(t.askedN, { n })}</span>
              </span>
              <Icon path={ICON.chevronRight} size={18} className={enquiry.go} />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
