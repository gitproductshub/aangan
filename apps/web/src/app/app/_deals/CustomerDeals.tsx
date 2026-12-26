'use client';

import Link from 'next/link';
import { useCallback, useState } from 'react';
import { Badge } from '../../../components/Chip';
import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { api } from '../../../lib/api';
import { useRefresh } from '../_admin/useRefresh';
import book from '../_customers/Customers.module.css';
import property from '../_property/Property.module.css';
import { amountText, type DealLine, placeText, stageTone } from './deal-types';
import styles from './Deals.module.css';

/** On the page of a customer: his deals, and the button for a new one. */
export function CustomerDeals({ id }: { id: string }) {
  const { messages, locale } = usePreferences();
  const t = messages.deal;
  const [deals, setDeals] = useState<DealLine[] | null>(null);
  const load = useCallback(async () => {
    const res = await api<{ items: DealLine[] }>(`/broker/deals?show=ALL&customer=${id}&limit=10`);
    if (res.ok) setDeals(res.data.items);
  }, [id]);
  useRefresh(load);
  if (!deals) return null;
  return (
    <section className={`${property.card} ${property.part}`} aria-label={t.customerDeals}>
      <h3 className={property.partTitle}>{t.customerDeals}</h3>
      {deals.length === 0 ? <p className={property.nowText}>{t.customerNone}</p> : null}
      <ul className={styles.mini}>
        {deals.map((d) => (
          <li key={d.id}>
            <Link href={`/app/deals/${d.id}`}>
              <span>
                <b>{placeText(d, messages, locale) ?? t.noPlace}</b>
                {d.amount === null ? null : <small>{amountText(d.kind, d.amount, messages)}</small>}
              </span>
              <Badge tone={stageTone(d.stage)}>{t.stages[d.stage]}</Badge>
              <Icon path={ICON.chevronRight} size={18} />
            </Link>
          </li>
        ))}
      </ul>
      <Link href={`/app/deals/add?customer=${id}`} className={book.kept}>
        {t.add}
      </Link>
    </section>
  );
}
