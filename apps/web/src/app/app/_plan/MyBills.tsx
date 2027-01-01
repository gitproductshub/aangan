'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Badge } from '../../../components/Chip';
import { Icon, ICON } from '../../../components/icons';
import { ListFooter } from '../../../components/ListFooter';
import { usePreferences } from '../../../components/PreferencesProvider';
import { dateText } from '../../../lib/date';
import { rupees } from '../../../lib/money';
import { BILL } from '../../../lib/page-icons';
import { Nothing } from '../_admin/ControlTable';
import { FIRST, type Place, useList } from '../_admin/useList';
import property from '../_property/Property.module.css';
import styles from './Bill.module.css';
import { BILL_TONE, boughtText, longText, type PaidLine } from './pay-types';

/** "My bills" on the page of the plan (Common p3 "Billing"; Phase 11.7): every payment, the newest on top. `empty`: what stands there without one; without it nothing does. */
export function MyBills({ empty }: { empty?: { title: string; sub: string } }) {
  const { messages, locale } = usePreferences();
  const t = messages.bill;
  const [place, setPlace] = useState<Place>(FIRST);
  const list = useList<PaidLine>('/my-bills', place, setPlace);
  if (!list.items || (list.items.length === 0 && !empty)) return null;
  return (
    <section className={`${property.card} ${property.part}`} aria-label={messages.brokerPlan.bills}>
      <h3 className={property.partTitle}>{messages.brokerPlan.bills}</h3>
      {list.items.length === 0 ? (
        <Nothing icon={BILL} title={empty?.title ?? ''} sub={empty?.sub} />
      ) : (
        <>
          <ul className={styles.list}>
            {list.items.map((b) => (
              <li key={b.id}>
                <Link href={`/app/plan/${b.id}`} prefetch={false} className={styles.row}>
                  <span className={styles.icon} aria-hidden="true">
                    <Icon path={BILL} size={20} />
                  </span>
                  <span className={styles.text}>
                    <b>
                      {boughtText(messages, b, locale)} · {longText(messages.pay, b.days, locale)}
                    </b>
                    <span>
                      {b.number} · {dateText(b.paidAt ?? b.at)}
                    </span>
                  </span>
                  <span className={styles.money}>
                    {rupees(b.paise / 100)}
                    <Badge tone={BILL_TONE[b.state]}>{t.states[b.state]}</Badge>
                  </span>
                  <Icon path={ICON.chevronRight} size={16} strokeWidth={2.2} />
                </Link>
              </li>
            ))}
          </ul>
          <div className={styles.foot}>
            <ListFooter {...list.pager} />
          </div>
        </>
      )}
    </section>
  );
}
