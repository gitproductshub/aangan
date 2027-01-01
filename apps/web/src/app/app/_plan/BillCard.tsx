'use client';

import { createPortal } from 'react-dom';
import { Button } from '../../../components/Button';
import { usePreferences } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import { dateText } from '../../../lib/date';
import { rupees } from '../../../lib/money';
import { COMPANY } from '../_admin/payment-types';
import help from '../_help/Help.module.css';
import property from '../_property/Property.module.css';
import styles from './Bill.module.css';
import { type BillPaper, boughtText, momentText } from './pay-types';

/** The bill of a payment that is there (V5-18; Phase 11.7): to read here, to print or to save as a PDF. The same one for the member and for Aangan. */
export function BillCard({ bill }: { bill: BillPaper }) {
  const t = usePreferences().messages.bill;
  const sheet = <BillSheet bill={bill} />;
  return (
    <section className={`${property.card} ${property.part}`} aria-label={t.title}>
      <h2 className={property.partTitle}>{t.title}</h2>
      <div className={styles.frame}>{sheet}</div>
      <Button fullWidth className={styles.print} onClick={() => window.print()}>
        {t.print}
      </Button>
      <p className={styles.hint}>{t.printSub}</p>
      {/* The same sheet beside the app: the only thing a printer gets (Help.module.css). */}
      {createPortal(<div className={help.printed}>{sheet}</div>, document.body)}
    </section>
  );
}

/** Always black on white, as on paper. */
function BillSheet({ bill }: { bill: BillPaper }) {
  const { messages, locale, brand } = usePreferences();
  const t = messages.bill;
  const total = rupees(bill.paise / 100);
  return (
    <article className={styles.sheet}>
      <header>
        {/* The logo for light pages: the sheet is white in both themes. */}
        {brand.logo ? <img src={brand.logo} alt={brand.name} height={34} /> : <b className={styles.brand}>{brand.name}</b>}
        <h1>{t.title}</h1>
      </header>
      <dl className={styles.about}>
        <div>
          <dt>{t.to}</dt>
          <dd>
            {bill.firm ? <b>{bill.firm}</b> : null}
            {bill.firm ? <span>{bill.payer}</span> : <b>{bill.payer}</b>}
            <span>{messages.panel.role[bill.role]}</span>
          </dd>
        </div>
        <div>
          <dt>{t.number}</dt>
          <dd>
            <b>{bill.number}</b>
          </dd>
          <dt>{t.date}</dt>
          <dd>
            <b>{dateText(bill.paidAt ?? bill.at)}</b>
          </dd>
        </div>
      </dl>
      <table>
        <thead>
          <tr>
            <th scope="col">{t.what}</th>
            <th scope="col">{t.amount}</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>
              <b>{bill.what ? boughtText(messages, bill, locale) : fill(t.plan, { r: messages.panel.role[bill.role], p: bill.name[locale] })}</b>
              <span>
                {bill.days === null ? t.tillOver : fill(t.days, { n: bill.days })}
                {bill.from && bill.to ? `, ${fill(t.period, { a: dateText(bill.from), b: dateText(bill.to) })}` : null}
              </span>
            </td>
            <td>{total}</td>
          </tr>
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">{t.total}</th>
            <td>{total}</td>
          </tr>
        </tfoot>
      </table>
      <dl className={styles.paid}>
        <div>
          <dt>{t.how}</dt>
          <dd>{bill.provider === 'UPI' ? 'UPI' : COMPANY[bill.provider]}</dd>
        </div>
        <div>
          <dt>{bill.provider === 'UPI' ? messages.pay.utr : messages.pay.payId}</dt>
          <dd>{bill.transactionId}</dd>
        </div>
        {bill.paidAt ? (
          <div>
            <dt>{t.paidOn}</dt>
            <dd>{momentText(bill.paidAt)}</dd>
          </div>
        ) : null}
      </dl>
      <footer>
        <p>{t.thanks}</p>
        <p>{t.foot}</p>
      </footer>
    </article>
  );
}
