'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Icon, ICON } from '../../../components/icons';
import { ListFooter } from '../../../components/ListFooter';
import { LoadFailed } from '../../../components/LoadFailed';
import { OptionGroup } from '../../../components/OptionGroup';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { fill } from '../../../i18n/config';
import { dayDate } from '../../../lib/date';
import { rupees } from '../../../lib/money';
import { ADD_ICON, initials } from '../../../lib/panel-nav';
import { type Column, ControlCard, ControlTable, NameCell, Nothing, useControlTable } from '../_admin/ControlTable';
import { FIRST, type Place, useList } from '../_admin/useList';
import book from '../_customers/Customers.module.css';
import enquiry from '../_enquiry/Enquiry.module.css';
import find from '../_find/Find.module.css';
import { type DealLine, placeText } from './deal-types';
import styles from './Deals.module.css';
import { useDealSummary } from './DealsScreen';
import { DealTabs } from './DealTabs';

/** What of a commission has come: a filled bar. */
export function CameBar({ received, total }: { received: number; total: number }) {
  return (
    <span className={styles.cameBar} aria-hidden="true">
      <i style={{ width: `${Math.min(100, Math.round((received / total) * 100))}%` }} />
    </span>
  );
}

/** "Commission tracker" (P4; Phase 5.4): what is still to come, what came, and the deals it comes from. */
export function CommissionScreen() {
  const { messages, locale } = usePreferences();
  const t = messages.deal;
  const wide = useControlTable();
  const summary = useDealSummary();
  const [show, setShow] = useState<'DUE' | 'DONE'>('DUE');
  const [place, setPlace] = useState<Place>(FIRST);
  const list = useList<DealLine>(`/broker/deals?show=${show}`, place, setPlace);
  const numbers = [
    { label: t.money.due, value: summary?.due.amount, sub: summary && summary.due.n > 0 ? (summary.due.n === 1 ? t.money.dueOne : fill(t.money.dueOf, { n: summary.due.n })) : '' },
    { label: t.money.month, value: summary?.month, sub: '' },
    { label: t.money.year, value: summary?.year, sub: summary ? fill(t.money.yearOf, { d: dayDate(summary.yearFrom) }) : '' },
    { label: t.money.running, value: summary?.running, sub: t.money.runningSub },
  ];
  const top = (
    <>
      <dl className={`${book.card} ${styles.numbers}`}>
        {numbers.map(({ label, value, sub }) => (
          <div key={label} data-due={label === t.money.due && (value ?? 0) > 0 ? '' : undefined}>
            <dt>{label}</dt>
            <dd>
              <b>{value === undefined ? '–' : rupees(value)}</b>
              {sub ? <small>{sub}</small> : null}
            </dd>
          </div>
        ))}
      </dl>
      <p className={styles.record}>{t.record}</p>
    </>
  );
  const which = (
    <OptionGroup
      look={wide ? 'compact' : undefined}
      label={t.moneyWhich}
      options={(['DUE', 'DONE'] as const).map((value) => ({ value, label: t.moneyTabs[value] }))}
      value={show}
      onChange={(next: 'DUE' | 'DONE') => {
        setPlace(FIRST);
        setShow(next);
      }}
    />
  );
  const empty = show === 'DUE' ? { icon: ADD_ICON.deal, good: true, title: t.noDue } : { icon: ADD_ICON.deal, title: t.noDone, sub: t.noDoneSub };
  const left = (d: DealLine) => Math.max(0, (d.feeTotal ?? 0) - d.received);

  if (wide) {
    const columns: Column<DealLine>[] = [
      {
        label: t.who,
        width: 250,
        cell: (d) => (
          <Link href={`/app/deals/${d.id}`} className={enquiry.cellLink}>
            <NameCell mark={initials(d.name)} name={d.name} sub={t.kindLong[d.kind]} />
          </Link>
        ),
      },
      { label: t.property, cell: (d) => placeText(d, messages, locale) ?? '—' },
      { label: t.commission, width: 140, cell: (d) => <b>{rupees(d.feeTotal ?? 0)}</b> },
      {
        label: t.came,
        width: 190,
        cell: (d) => (
          <span className={styles.stageCell}>
            {rupees(d.received)}
            <CameBar received={d.received} total={d.feeTotal ?? 1} />
          </span>
        ),
      },
      { label: t.left, width: 150, cell: (d) => (left(d) > 0 ? <b className={styles.due}>{rupees(left(d))}</b> : <span className={styles.all}>{t.allCame}</span>) },
      {
        label: messages.admin.view,
        width: 70,
        cell: (d) => (
          <Link href={`/app/deals/${d.id}`} className={enquiry.arrow} aria-label={`${messages.admin.view}: ${d.name}`}>
            <Icon path={ICON.chevronRight} size={16} strokeWidth={2.2} />
          </Link>
        ),
      },
    ];
    return (
      <div className={book.page}>
        {top}
        <ControlCard head={<DealTabs value="money" />} right={which}>
          <ControlTable list={list} columns={columns} empty={empty} />
        </ControlCard>
      </div>
    );
  }
  return (
    <div className={book.page}>
      <DealTabs value="money" />
      {top}
      {which}
      {!list.items ? (
        list.failed ? (
          <LoadFailed onRetry={() => void list.load()} />
        ) : (
          <SkeletonList rows={3} label={messages.common.loading} />
        )
      ) : list.items.length === 0 ? (
        <div className={`${find.card} ${find.none}`}>
          <Nothing {...empty} />
        </div>
      ) : (
        <>
          <ul className={`${find.card} ${enquiry.lines}`}>
            {list.items.map((d) => (
              <li key={d.id}>
                <Link href={`/app/deals/${d.id}`} className={enquiry.line}>
                  <span className={enquiry.lineText}>
                    <span className={enquiry.lineTop}>
                      <b>{d.name}</b>
                      {left(d) > 0 ? <b className={styles.due}>{rupees(left(d))}</b> : <span className={styles.all}>{t.allCame}</span>}
                    </span>
                    <span className={enquiry.lineSub}>{placeText(d, messages, locale) ?? t.kindLong[d.kind]}</span>
                    <span className={styles.lineEnd}>
                      <span>{`${t.came}: ${fill(t.of, { a: rupees(d.received), b: rupees(d.feeTotal ?? 0) })}`}</span>
                    </span>
                    <CameBar received={d.received} total={d.feeTotal ?? 1} />
                  </span>
                  <Icon path={ICON.chevronRight} size={18} className={enquiry.go} />
                </Link>
              </li>
            ))}
          </ul>
          <ListFooter {...list.pager} />
        </>
      )}
    </div>
  );
}
