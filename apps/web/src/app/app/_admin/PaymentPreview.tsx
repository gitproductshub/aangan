'use client';

import { useEffect, useState } from 'react';
import type { UpiId } from '@aangan/validation';
import { usePreferences } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { rupees } from '../../../lib/money';
import { days } from './member-types';
import type { PaymentSettings } from './payment-types';
import styles from './Payment.module.css';

/** "This is what a member sees" (locked screen): the QR code is a real one of the ID that stands in the field. `upi`: null = not right yet, undefined = by a company. */
export function PaymentPreview({ upi, company, example }: { upi: UpiId | null | undefined; company: string; example: PaymentSettings['example'] }) {
  const { messages, locale } = usePreferences();
  const t = messages.paySet;
  const asked = upi ? new URLSearchParams({ id: upi.id, name: upi.name }).toString() : '';
  const [qr, setQr] = useState({ asked: '', svg: '' });
  useEffect(() => {
    if (!asked) return;
    let on = true;
    // Not for every letter he types.
    const wait = setTimeout(async () => {
      const res = await api<{ svg: string }>(`/admin/payment/qr?${asked}`);
      if (on && res.ok) setQr({ asked, svg: res.data.svg });
    }, 300);
    return () => {
      on = false;
      clearTimeout(wait);
    };
  }, [asked]);
  const byCompany = upi === undefined;
  const long = example.days === 30 ? t.month : days(example.days, locale);
  return (
    <aside className={`${styles.card} ${styles.preview}`} aria-label={t.preview}>
      <h3>{t.preview}</h3>
      <div className={styles.phone}>
        <div className={styles.screen}>
          <div className={styles.phoneTop}>
            <span>9:41</span>
            <span>5G</span>
          </div>
          <p className={styles.phoneTitle}>{t.planPay}</p>
          <div className={styles.phoneBody}>
            <div className={styles.amount}>
              <p>
                <span>
                  {messages.panel.role.BROKER} {example.name[locale]} · {long}
                </span>
                <b>{rupees(example.price)}</b>
              </p>
              <span>INV-1024</span>
            </div>
            <div className={styles.qr}>
              {byCompany ? (
                <p className={styles.companyName}>
                  {company}
                  <span>UPI · Card · Netbanking</span>
                </p>
              ) : upi && qr.asked === asked ? (
                <img alt={t.qrAlt} src={`data:image/svg+xml;utf8,${encodeURIComponent(qr.svg)}`} />
              ) : null}
            </div>
            <p className={styles.payTo}>{byCompany ? fill(t.payByCompany, { name: company }) : upi ? fill(t.payTo, { id: upi.id }) : t.upiWrong}</p>
            <span className={styles.payButton}>{byCompany ? t.payNow : t.payInApp}</span>
            {byCompany ? null : (
              <p className={styles.utr}>
                {t.utr}
                <b>{t.utrOn}</b>
              </p>
            )}
          </div>
        </div>
      </div>
      <p className={styles.small}>{t.sampleData}</p>
    </aside>
  );
}
