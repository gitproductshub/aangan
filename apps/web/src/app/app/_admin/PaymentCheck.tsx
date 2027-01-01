'use client';

import { type ReactNode, useState } from 'react';
import { Icon } from '../../../components/icons';
import { ListFooter } from '../../../components/ListFooter';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { rupees } from '../../../lib/money';
import { BILL, PICTURES } from '../../../lib/page-icons';
import { boughtText, longText, momentText } from '../_plan/pay-types';
import { useMember } from '../member-context';
import { Nothing } from './ControlTable';
import { InfoCard } from './InfoCard';
import type { CheckRow } from './payment-types';
import styles from './Payment.module.css';
import { ReasonDialog } from './ReasonDialog';
import records from './Records.module.css';
import { FIRST, type Place, useList } from './useList';

const HOUR = 3_600_000;

/** "UPI check" (V5-18; Phase 11.5), the second tab of the locked payment screen: look into the bank app, then "Payment received" or "Not received". */
export function PaymentCheck({ onDecided }: { onDecided: () => Promise<void> }) {
  const admin = useMember().role === 'SUPER_ADMIN';
  const { messages, locale } = usePreferences();
  const t = messages.paySet;
  const [test, setTest] = useState(false);
  const [place, setPlace] = useState<Place>(FIRST);
  const [asking, setAsking] = useState<{ row: CheckRow; yes: boolean } | null>(null);
  const [photo, setPhoto] = useState<CheckRow | null>(null);
  const list = useList<CheckRow>(`/admin/payments/check${test ? '?test=1' : ''}`, place, setPlace);
  const labels = [t.member, t.plan, t.amount, 'UTR', t.when, t.status];
  const cell = (at: number, children: ReactNode) => <td data-label={labels[at]}>{children}</td>;
  return (
    <div className={styles.check}>
      <section className={styles.card}>
        <div className={styles.checkHead}>
          <h2>{t.check}</h2>
          {admin ? (
            <button
              type="button"
              className={records.tests}
              aria-pressed={test}
              onClick={() => {
                setTest(!test);
                setPlace(FIRST);
              }}
            >
              {messages.locker.admin.tests}
            </button>
          ) : null}
        </div>
        <p className={styles.sub}>{t.checkSub}</p>
      </section>
      {!list.items ? (
        list.failed ? <LoadFailed onRetry={() => void list.load()} /> : <SkeletonList rows={4} label={messages.common.loading} />
      ) : (
        <div className={styles.tableCard}>
          {list.items.length === 0 ? (
            <Nothing icon={BILL} title={t.checkNone} sub={t.checkNoneSub} />
          ) : (
            <>
              <table className={`${styles.table} ${styles.checkTable}`}>
                <thead>
                  <tr>
                    {labels.map((label) => (
                      <th key={label} scope="col">
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {list.items.map((row) => (
                    <tr key={row.id}>
                      {cell(0, <div><b>{row.member.fullName}</b><p>{messages.panel.role[row.member.role]}</p></div>)}
                      {cell(1, <div>{boughtText(messages, row, locale)}<p>{longText(messages.pay, row.days, locale)}</p></div>)}
                      {cell(2, <b>{rupees(row.paise / 100)}</b>)}
                      {cell(3, (
                        <div>
                          <b className={styles.utrNumber}>{row.utr}</b>
                          {row.photo ? (
                            <button type="button" className={styles.shot} onClick={() => setPhoto(row)}>
                              <Icon path={PICTURES} size={15} strokeWidth={2} />
                              {t.shot}
                            </button>
                          ) : null}
                        </div>
                      ))}
                      {cell(4, <span>{momentText(row.sentAt)}</span>)}
                      {cell(5, <State row={row} onAsk={(yes) => setAsking({ row, yes })} />)}
                    </tr>
                  ))}
                </tbody>
              </table>
              <div>
                <ListFooter {...list.pager} />
              </div>
            </>
          )}
        </div>
      )}
      {photo ? (
        <InfoCard
          mark={<Icon path={PICTURES} size={24} strokeWidth={1.8} />}
          name={t.shot}
          under={photo.member.fullName}
          facts={
            <div>
              <dt>UTR</dt>
              <dd>{photo.utr}</dd>
            </div>
          }
          onClose={() => setPhoto(null)}
        >
          <img className={styles.shotBig} alt={t.shot} src={`/api/v1/admin/payments/${photo.id}/photo/big`} />
        </InfoCard>
      ) : null}
      {asking ? (
        <SayWhether
          payment={{ id: asking.row.id, name: asking.row.member.fullName, paise: asking.row.paise, utr: asking.row.utr, days: asking.row.days, what: asking.row.what }}
          yes={asking.yes}
          onClose={() => setAsking(null)}
          onDone={() => {
            setAsking(null);
            void list.load();
            void onDecided();
          }}
        />
      ) : null}
    </div>
  );
}

/** "Payment received" or "Not received": what happens then, and the reason that the member reads. */
export function SayWhether({ payment, yes, onClose, onDone }: { payment: { id: string; name: string; paise: number; utr: string; days: number | null; what: CheckRow['what'] }; yes: boolean; onClose: () => void; onDone: () => void }) {
  const { paySet: t, promote } = usePreferences().messages;
  const toast = useToast();
  const place = payment.what !== null;
  return (
    <ReasonDialog
      title={yes ? t.askYes : t.askNo}
      sub={fill(yes ? (place ? promote.admin.payYes : t.askYesSub) : place ? promote.admin.payNo : t.askNoSub, { name: payment.name, a: rupees(payment.paise / 100), u: payment.utr, n: payment.days ?? '' })}
      button={yes ? t.yesPaid : t.noPaid}
      noReason={yes}
      danger={!yes}
      ready={yes ? [] : t.notFoundReasons}
      send={(reason) => api(`/admin/payments/${payment.id}/${yes ? 'found' : 'not-found'}`, { method: 'POST', body: yes ? {} : { reason } })}
      onClose={onClose}
      onDone={() => {
        toast(yes ? t.paidToast : t.unpaidToast);
        onDone();
      }}
    />
  );
}

function State({ row, onAsk }: { row: CheckRow; onAsk: (yes: boolean) => void }) {
  const t = usePreferences().messages.paySet;
  if (row.state === 'PAID') return <span className={styles.state} data-tone="ok">{t.isPaid}</span>;
  if (row.state === 'REFUSED') {
    return (
      <div className={styles.act}>
        <span className={styles.state} data-tone="bad">{t.isUnpaid}</span>
        <button type="button" className={styles.after} onClick={() => onAsk(true)}>{t.after}</button>
      </div>
    );
  }
  const left = row.until ? Math.max(1, Math.ceil((new Date(row.until).getTime() - Date.now()) / HOUR)) : 0;
  return (
    <div className={styles.act}>
      <span className={styles.state} data-tone="warn">{row.state === 'EXPIRED' ? t.dayOver : left === 0 ? t.notOn : left === 1 ? t.runsOne : fill(t.runsN, { n: left })}</span>
      <div>
        <button type="button" className={styles.yes} onClick={() => onAsk(true)}>{t.yesPaid}</button>
        <button type="button" className={styles.no} onClick={() => onAsk(false)}>{t.noPaid}</button>
      </div>
    </div>
  );
}
