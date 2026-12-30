'use client';

import type { ListingPurpose } from '@aangan/validation';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { EmptyState } from '../../../components/EmptyState';
import { LoadFailed } from '../../../components/LoadFailed';
import { OneLine } from '../../../components/OneLine';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import guide from '../_customer/Guide.module.css';
import find from '../_find/Find.module.css';
import help from '../_help/Help.module.css';
import property from '../_property/Property.module.css';
import type { Entry } from '../_property/property-types';
import { failText } from '../_property/property-errors';
import { TypeCards } from '../_property/TypeCards';
import styles from './Agreement.module.css';

/** Answer of GET /helping/:code. */
interface Offer {
  owner: string;
  state: 'OPEN' | 'MINE' | 'OWN' | 'GONE';
  listingId: string | null;
}

/** The link of an owner, opened by the helper: for whom, then the same first tap as "Add my property". */
export function AddForOwner({ code }: { code: string }) {
  const { messages } = usePreferences();
  const t = messages.agreement.offer;
  const router = useRouter();
  const [offer, setOffer] = useState<Offer | null>(null);
  const [types, setTypes] = useState<Entry[] | null>(null);
  const [purpose, setPurpose] = useState<ListingPurpose>('SELL');
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    const [res, list] = await Promise.all([api<Offer>(`/helping/${encodeURIComponent(code)}`), api<Entry[]>('/lists/PROPERTY')]);
    setFailed(!list.ok || (!res.ok && res.status !== 400));
    if (res.ok) setOffer(res.data);
    else if (res.status === 400) setOffer({ owner: '', state: 'GONE', listingId: null });
    if (list.ok) setTypes(list.data);
  }, [code]);
  useEffect(() => void load(), [load]);
  if (!offer) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={3} label={messages.common.loading} />;
  if (offer.state === 'GONE') return (
      <EmptyState
        title={t.gone}
        sub={t.goneSub}
        action={
          <Link href="/app" className={find.goFind}>
            {messages.panel.soonBack}
          </Link>
        }
      />
    );
  if (offer.state === 'OWN' || offer.listingId)
    return (
      <EmptyState
        title={offer.listingId ? fill(t.title, { n: offer.owner }) : t.own}
        sub={offer.listingId ? fill(t.sub, { n: offer.owner }) : t.ownSub}
        action={
          <Link href={offer.listingId ? `/app/listings/${offer.listingId}` : '/app/add-for'} className={find.goFind}>
            {offer.listingId ? t.goOn : messages.agreement.pages['add-for'][0]}
          </Link>
        }
      />
    );
  const start = async (type: Entry) => {
    setBusy(true);
    setError(null);
    const res = await api<{ id: string }>(`/helping/${code}/start`, { method: 'POST', body: { purpose, typeId: type.id } });
    if (res.ok) return router.replace(`/app/listings/${res.data.id}/edit`);
    setBusy(false);
    if (res.error.code === 'HELP_GONE') void load();
    else setError(res.error.code === 'AGREEMENT_OFF' ? messages.agreement.wrong.OFF : failText(res.error.code, messages));
  };
  return (
    <section className={`${property.card} ${property.part} ${styles.first}`}>
      <div>
        <h2 className={help.big}>{fill(t.title, { n: offer.owner })}</h2>
        <p className={property.nowText}>{fill(t.sub, { n: offer.owner })}</p>
      </div>
      {error ? <OneLine className={guide.failed}>{error}</OneLine> : null}
      <TypeCards purpose={purpose} onPurpose={setPurpose} types={types} value={null} busy={busy} onPick={(type) => void start(type)} />
    </section>
  );
}
