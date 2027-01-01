'use client';

import Link from 'next/link';
import { type ReactNode, useCallback, useState } from 'react';
import { Button } from '../../../components/Button';
import { Badge } from '../../../components/Chip';
import { EmptyState } from '../../../components/EmptyState';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { rupees } from '../../../lib/money';
import { BILL } from '../../../lib/page-icons';
import { initials } from '../../../lib/panel-nav';
import find from '../_find/Find.module.css';
import { BillCard } from '../_plan/BillCard';
import { BILL_TONE, boughtText, longText, momentText } from '../_plan/pay-types';
import property from '../_property/Property.module.css';
import { useMember } from '../member-context';
import { Nothing } from './ControlTable';
import { Fact } from './InfoCard';
import members from './Members.module.css';
import { COMPANY, type PaymentFull } from './payment-types';
import { SayWhether } from './PaymentCheck';
import styles from './Payments.module.css';
import { useRefresh } from './useRefresh';

/** One payment (P1, P7 "Payments aur invoices"; Phase 11.7): who, what, how, what happened, and its bill. A payment by UPI is decided here too. */
export function OnePayment({ id }: { id: string }) {
  const { messages, locale } = usePreferences();
  const { payments: t, bill: b, pay } = messages;
  const { role, rights } = useMember();
  const [payment, setPayment] = useState<PaymentFull | null>(null);
  const [failed, setFailed] = useState<'gone' | 'load' | null>(null);
  const [asking, setAsking] = useState<boolean | null>(null);
  const load = useCallback(async () => {
    const res = await api<PaymentFull>(`/admin/payments/${id}`);
    setFailed(res.ok ? null : res.status === 404 || res.status === 400 ? 'gone' : 'load');
    if (res.ok) setPayment(res.data);
  }, [id]);
  useRefresh(load);
  if (failed === 'gone')
    return (
      <EmptyState
        title={t.gone}
        sub={t.goneSub}
        action={
          <Link href="/app/payments" className={find.goFind}>
            {t.toList}
          </Link>
        }
      />
    );
  if (!payment) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={4} label={messages.common.loading} />;

  const { member, state } = payment;
  const upi = payment.provider === 'UPI';
  const open = upi && (state === 'WAITING' || state === 'EXPIRED');
  const company = COMPANY[payment.provider];
  const acts: [string, string | null, string?][] = [
    [t.opened, payment.at],
    ...(payment.sentAt && upi ? [[t.sent, payment.sentAt] as [string, string]] : []),
    ...(state === 'EXPIRED' ? [[t.over, null] as [string, null]] : []),
    ...(state === 'CANCELLED' ? [[t.closed, null] as [string, null]] : []),
    ...(payment.decidedAt && (state === 'PAID' || state === 'REFUSED') ? [[state === 'PAID' ? t.paid : t.refused, payment.decidedAt, fill(t.by, { n: payment.decidedBy ?? company })] as [string, string, string]] : []),
  ];
  return (
    <div className={styles.two}>
      <div className={styles.column}>
        <section className={`${property.card} ${property.part}`} aria-label={payment.number}>
          <div className={styles.head}>
            <span className={styles.amount}>{rupees(payment.paise / 100)}</span>
            <span className={styles.marks}>
              {payment.test ? <Badge tone="info">{messages.switchPanel.tag}</Badge> : null}
              <Badge tone={BILL_TONE[state]}>{b.states[state]}</Badge>
            </span>
          </div>
          <div className={styles.who}>
            <span className={members.avatar} aria-hidden="true">
              {initials(member.fullName)}
            </span>
            <div className={members.whoText}>
              <p className={styles.name}>
                {role === 'SUPER_ADMIN' || rights?.includes('members.view') ? (
                  <Link href={`/app/members/${member.id}`} prefetch={false}>
                    {member.fullName}
                  </Link>
                ) : (
                  member.fullName
                )}
              </p>
              <p className={styles.under}>{[member.firm, messages.panel.role[member.role]].filter(Boolean).join(' · ')}</p>
            </div>
          </div>
          <dl className={styles.facts}>
            <Fact label={t.forPlan}>
              {boughtText(messages, payment, locale)} · {longText(pay, payment.days, locale)}
            </Fact>
            <Fact label={b.number}>{payment.number}</Fact>
            <Fact label={t.paidBy}>{company}</Fact>
            {payment.transactionId ? <Fact label={upi ? pay.utr : pay.payId}>{payment.transactionId}</Fact> : null}
          </dl>
          {payment.reason ? <p className={styles.reason}>{payment.reason}</p> : null}
        </section>
        {open || (upi && state === 'REFUSED') ? (
          <section className={`${property.card} ${property.part}`} aria-label={open ? t.ask : t.later}>
            <h2 className={property.partTitle}>{open ? t.ask : t.later}</h2>
            <p className={property.nowText}>{t.askSub}</p>
            {payment.photo ? <img className={styles.shot} alt={messages.paySet.shot} src={`/api/v1/admin/payments/${id}/photo/big`} /> : null}
            <div className={`${styles.buttons} ${open ? styles.both : ''}`}>
              {open ? (
                <Button variant="outline" onClick={() => setAsking(false)}>
                  {messages.paySet.noPaid}
                </Button>
              ) : null}
              <Button onClick={() => setAsking(true)}>{messages.paySet.yesPaid}</Button>
            </div>
          </section>
        ) : null}
        <section className={`${property.card} ${property.part}`} aria-label={t.happened}>
          <h2 className={property.partTitle}>{t.happened}</h2>
          <ol className={styles.acts}>
            {acts.map(([what, at, by]) => (
              <Act key={what} what={what}>
                {[at && momentText(at), by].filter(Boolean).join(', ')}
              </Act>
            ))}
          </ol>
        </section>
      </div>
      {payment.bill ? (
        <BillCard bill={payment.bill} />
      ) : (
        <section className={`${property.card} ${property.part}`}>
          <Nothing icon={BILL} title={t.noBill} sub={t.noBillSub} />
        </section>
      )}
      {asking !== null ? (
        <SayWhether
          payment={{ id, name: member.fullName, paise: payment.paise, utr: payment.transactionId ?? '', days: payment.days, what: payment.what }}
          yes={asking}
          onClose={() => setAsking(null)}
          onDone={() => {
            setAsking(null);
            void load();
          }}
        />
      ) : null}
    </div>
  );
}

function Act({ what, children }: { what: string; children: ReactNode }) {
  return (
    <li>
      <b>{what}</b>
      {children ? <span>{children}</span> : null}
    </li>
  );
}
