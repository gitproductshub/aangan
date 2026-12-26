'use client';

import Link from 'next/link';
import { useCallback, useState } from 'react';
import { Badge } from '../../../components/Chip';
import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { api } from '../../../lib/api';
import { dateText } from '../../../lib/date';
import { useRefresh } from '../_admin/useRefresh';
import agreement from '../_agreement/Agreement.module.css';
import { STATE_TONE } from '../_agreement/agreement-types';
import { whatOf } from '../_enquiry/enquiry-types';
import property from '../_property/Property.module.css';
import { type CustomerClaim, type CustomerFull, isWish, type NeedLine } from './customer-types';
import styles from './Customers.module.css';

/** On the page of a customer (Phase 5.8): which brokers look for him too, and for which properties he is registered. */
export function CustomerBrokers({ customer: c }: { customer: CustomerFull }) {
  const { messages, locale } = usePreferences();
  const t = messages.agreement.need;
  const [needs, setNeeds] = useState<NeedLine[] | null>(null);
  const [claims, setClaims] = useState<CustomerClaim[]>([]);
  const load = useCallback(async () => {
    const [sent, registered] = await Promise.all([api<{ items: NeedLine[] }>(`/broker/needs/${c.id}`), api<{ items: CustomerClaim[] }>(`/broker/claims/customer/${c.id}`)]);
    if (sent.ok) setNeeds(sent.data.items);
    if (registered.ok) setClaims(registered.data.items);
  }, [c.id]);
  useRefresh(load);
  if (!needs) return null;
  const wish = isWish(c);
  return (
    <>
      <section className={`${property.card} ${property.part}`} aria-label={t.title}>
        <h3 className={property.partTitle}>{t.title}</h3>
        {needs.length === 0 ? <p className={property.nowText}>{wish ? t.sub : t.empty}</p> : null}
        {needs.length > 0 ? (
          <ul className={agreement.withList}>
            {needs.map((n) => (
              <li key={n.id}>
                <Link href={`/app/agreements/${n.id}`}>
                  <span>
                    <b>{n.name}</b>
                    <span className={agreement.small}>{dateText(n.at)}</span>
                  </span>
                  <Badge tone={STATE_TONE[n.state]}>{messages.agreement.states[n.state]}</Badge>
                  <Icon path={ICON.chevronRight} size={18} strokeWidth={2.2} />
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
        <Link href={wish ? `/app/customers/${c.id}/send` : `/app/customers/${c.id}/edit`} className={styles.kept}>
          {!wish ? messages.book.change : needs.length > 0 ? t.more : t.page}
        </Link>
      </section>
      {claims.length > 0 ? (
        <section className={`${property.card} ${property.part}`} aria-label={messages.claims.ofCustomer}>
          <h3 className={property.partTitle}>{messages.claims.ofCustomer}</h3>
          <ul className={styles.claims}>
            {claims.map((r) => (
              <li key={r.id}>
                <span>
                  {r.property ? <Link href={r.property.mine ? `/app/listings/${r.property.id}` : `/app/find/${r.property.id}`}>{whatOf(r.property, messages, locale)}</Link> : <b>{messages.book.placeGone}</b>}
                  <small>{dateText(r.at)}</small>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
