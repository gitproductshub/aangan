'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Badge } from '../../../components/Chip';
import { Icon, ICON } from '../../../components/icons';
import { ListFooter } from '../../../components/ListFooter';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { dateText } from '../../../lib/date';
import { rupees } from '../../../lib/money';
import { BANK, BILL, COIN } from '../../../lib/page-icons';
import { initials } from '../../../lib/panel-nav';
import { useTabInAddress } from '../../../lib/useTabInAddress';
import { BILL_TONE, boughtText, longText } from '../_plan/pay-types';
import { useMember } from '../member-context';
import { type Column, ControlCard, ControlTable, ControlTabs, NameCell, Nothing, TICK, useControlTable } from './ControlTable';
import look from './Listings.module.css';
import { MemberSearch, SearchHelp } from './ListTools';
import members from './Members.module.css';
import { COMPANY, PAY_SHOWS, type PaymentLine, type PaymentNumbers, type PayShow } from './payment-types';
import { PaymentCheck } from './PaymentCheck';
import styles from './Payments.module.css';
import records from './Records.module.css';
import { StatCard } from './StatCard';
import { FIRST, type Place, useList } from './useList';
import { useRefresh } from './useRefresh';

interface View {
  text: string;
  q: string;
  /** Those of the test accounts instead of the real ones. */
  test: boolean;
  place: Place;
}
const START: View = { text: '', q: '', test: false, place: FIRST };
/** Coming back from one payment shows the same list (this tab of the browser, this login). */
let kept: { key: string; view: View } | null = null;

/** "Payments aur invoices" (P1; P7 Finance Manager, "alag menu"; Phase 11.7): what came in, what has to be looked at, and every bill. */
export function PaymentsScreen() {
  const { messages } = usePreferences();
  const t = messages.payments;
  const wide = useControlTable();
  const [show, setShow] = useTabInAddress<PayShow>('show', 'ALL', { WAITING: 'check', PAID: 'paid', REFUSED: 'refused', UNPAID: 'unpaid' });
  const { id: key } = useMember();
  const [view, setView] = useState<View>(() => (kept?.key === key ? kept.view : START));
  useEffect(() => {
    kept = { key, view };
  }, [key, view]);
  const [numbers, setNumbers] = useState<PaymentNumbers | null>(null);
  const query = view.test ? '?test=1' : '';
  const load = useCallback(async () => {
    const res = await api<PaymentNumbers>(`/admin/payments/numbers${query}`);
    if (res.ok) setNumbers(res.data);
  }, [query]);
  useRefresh(load);
  const go = (next: PayShow) => {
    setShow(next);
    setView((v) => ({ ...v, place: FIRST }));
  };
  // Only what waits has its number in the tab: the others say theirs under the list, and stay short.
  const count = (value: PayShow) => (value === 'WAITING' && numbers?.WAITING ? ` (${numbers.WAITING})` : '');
  const tabs = <ControlTabs label={t.which} value={show} options={PAY_SHOWS.map((value) => ({ value, label: `${t.shows[value]}${count(value)}` }))} onChange={go} />;
  const waits = numbers?.WAITING ?? 0;
  return (
    <div className={`${members.page} ${styles.page}`}>
      <div className={`${members.stats} ${styles.stats}`}>
        <StatCard tone={members.ok} icon={COIN} label={t.month} value={numbers ? rupees(numbers.month.paise / 100) : undefined} sub={numbers ? (numbers.month.n === 1 ? t.countOne : fill(t.count, { n: numbers.month.n })) : undefined} pressed={show === 'PAID'} onClick={() => go('PAID')} />
        <StatCard tone={waits > 0 ? members.warn : members.info} icon={BANK} label={t.toCheck} value={numbers?.WAITING} sub={numbers ? (waits > 0 ? t.toCheckSub : t.noCheck) : undefined} pressed={show === 'WAITING'} onClick={() => go('WAITING')} />
      </div>
      {show === 'WAITING' ? (
        <>
          <div className={styles.tabs}>{tabs}</div>
          <PaymentCheck onDecided={load} />
        </>
      ) : (
        <PaymentList key={show} show={show} view={view} setView={setView} tabs={tabs} wide={wide} />
      )}
    </div>
  );
}

function PaymentList({ show, view, setView, tabs, wide }: { show: PayShow; view: View; setView: (next: (v: View) => View) => void; tabs: React.ReactNode; wide: boolean }) {
  const { messages, locale } = usePreferences();
  const { payments: t, bill: b, admin: a } = messages;
  const { role } = useMember();
  const { q, test } = view;
  const filters = new URLSearchParams({ ...(show !== 'ALL' && { show }), ...(q && { q }), ...(test && { test: '1' }) }).toString();
  const list = useList<PaymentLine>(`/admin/payments${filters ? `?${filters}` : ''}`, view.place, (place) => setView((v) => ({ ...v, place })));
  const pick = (next: Partial<View>) => setView((v) => ({ ...v, place: FIRST, ...next }));
  // Staff of Aangan have only the real ones; the test accounts are Super Admin's.
  const tests =
    role === 'SUPER_ADMIN' ? (
      <button type="button" className={records.tests} aria-pressed={test} onClick={() => pick({ test: !test })}>
        {messages.locker.admin.tests}
      </button>
    ) : null;
  const search = <MemberSearch text={view.text} q={q} paper label={t.search} placeholder={t.search} className={wide ? look.search : undefined} onText={(text) => setView((v) => ({ ...v, text }))} onSearch={(next) => pick({ q: next })} />;
  const help = <SearchHelp text={view.text} paper />;
  const state = (r: PaymentLine) => <Badge tone={BILL_TONE[r.state]}>{b.states[r.state]}</Badge>;
  const what = (r: PaymentLine) => `${boughtText(messages, r, locale)} · ${longText(messages.pay, r.days, locale)}`;
  const day = (r: PaymentLine) => dateText(r.paidAt ?? r.at);
  const empty = q ? { icon: BILL, title: t.none, sub: t.noneFound } : { icon: show === 'REFUSED' ? TICK : BILL, good: show === 'REFUSED', title: t.none, sub: t.noneSub };

  if (wide) {
    const columns: Column<PaymentLine>[] = [
      { label: a.member, cell: (r) => <NameCell mark={initials(r.member.fullName)} name={r.member.fullName} sub={r.member.firm} /> },
      { label: a.role, width: 120, cell: (r) => messages.panel.role[r.member.role] },
      { label: t.forPlan, width: 180, cell: what },
      { label: b.amount, width: 110, cell: (r) => <b>{rupees(r.paise / 100)}</b> },
      {
        label: t.paidBy,
        width: 170,
        cell: (r) => (
          <span className={styles.way}>
            {COMPANY[r.provider]}
            {r.transactionId ? <span>{r.transactionId}</span> : null}
          </span>
        ),
      },
      {
        label: b.title,
        width: 130,
        cell: (r) => (
          <span className={styles.way}>
            {r.number}
            <span>{day(r)}</span>
          </span>
        ),
      },
      { label: a.status, width: 120, cell: state },
    ];
    return (
      <ControlCard
        head={tabs}
        right={
          <div className={look.right}>
            {tests}
            {search}
          </div>
        }
      >
        {help}
        <ControlTable
          list={list}
          columns={columns}
          empty={empty}
          action={{
            label: a.action,
            width: 90,
            cell: (r) => (
              <Link href={`/app/payments/${r.id}`} prefetch={false} className={`${members.open} ${look.openLink}`} aria-label={`${a.view}: ${r.number}`}>
                {a.view}
              </Link>
            ),
          }}
        />
      </ControlCard>
    );
  }
  return (
    <div className={members.panel}>
      <div className={members.tools}>
        {tabs}
        {search}
        {help}
        {tests}
      </div>
      {!list.items ? (
        <div className={members.quiet}>{list.failed ? <LoadFailed onRetry={() => void list.load()} /> : <SkeletonList rows={5} label={messages.common.loading} />}</div>
      ) : list.items.length === 0 ? (
        <div className={look.empty}>
          <Nothing {...empty} />
        </div>
      ) : (
        <>
          <ul className={members.lines}>
            {list.items.map((r) => (
              <li key={r.id}>
                <Link href={`/app/payments/${r.id}`} prefetch={false} className={members.line}>
                  <span className={members.avatar} aria-hidden="true">
                    {initials(r.member.fullName)}
                  </span>
                  <span className={members.whoText}>
                    <span className={look.top}>
                      <span className={members.lineName}>{r.member.fullName}</span>
                      {state(r)}
                    </span>
                    <span className={styles.sum}>
                      <b>{rupees(r.paise / 100)}</b> {what(r)}
                    </span>
                    <span className={look.where}>
                      {messages.panel.role[r.member.role]}  ·  {day(r)}
                    </span>
                  </span>
                  <span className={members.go}>
                    <Icon path={ICON.chevronRight} size={18} strokeWidth={2.4} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <div className={members.foot}>
            <ListFooter {...list.pager} />
          </div>
        </>
      )}
    </div>
  );
}
