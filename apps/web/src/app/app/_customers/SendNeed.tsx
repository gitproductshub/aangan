'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { api } from '../../../lib/api';
import { SeekMark } from '../_agreement/AboutPicture';
import { ToBroker } from '../_agreement/ToBroker';
import enquiry from '../_enquiry/Enquiry.module.css';
import property from '../_property/Property.module.css';
import { budgetOf, type CustomerFull, isWish, wantsOf } from './customer-types';

/** "Grahak ki requirement dusre dalal ko bhej sake" (P4 Network, V4-2; Phase 5.8): what he looks for goes, never who he is. */
export function SendNeed({ id }: { id: string }) {
  const { messages, locale } = usePreferences();
  const t = messages.agreement.need;
  const router = useRouter();
  const [c, setCustomer] = useState<CustomerFull | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    const res = await api<CustomerFull>(`/broker/customers/${id}`);
    if (!res.ok && res.status !== 0 && res.status < 500) return router.replace('/app/customers');
    // Nothing is written down that somebody could look for.
    if (res.ok && !isWish(res.data)) return router.replace(`/app/customers/${id}`);
    setFailed(!res.ok);
    if (res.ok) setCustomer(res.data);
  }, [id, router]);
  useEffect(() => void load(), [load]);
  if (!c) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={4} label={messages.common.loading} />;
  const budget = budgetOf(c, messages);
  const which = (
    <section className={`${property.card} ${enquiry.line}`} aria-label={t.glimpse}>
      <span className={enquiry.shot}>
        <SeekMark />
      </span>
      <span className={enquiry.lineText}>
        <span className={enquiry.lineSub}>{t.goes}</span>
        <b>{wantsOf(c, messages, locale)}</b>
        {budget ? <span className={enquiry.price}>{budget}</span> : null}
      </span>
    </section>
  );
  return <ToBroker kind="NEED" purpose={c.purpose} price={c.max} which={which} quiet={t.hidden} list={`/brokers?customerId=${id}&`} send={(given) => api<{ id: string }>('/broker/needs', { method: 'POST', body: { customerId: id, ...given } })} />;
}
