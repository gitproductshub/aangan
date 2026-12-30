'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { EmptyState } from '../../../components/EmptyState';
import { Icon, ICON } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { api } from '../../../lib/api';
import { useRefresh } from '../_admin/useRefresh';
import { useMember } from '../member-context';
import enquiry from '../_enquiry/Enquiry.module.css';
import find from '../_find/Find.module.css';
import { Picture } from '../_property/Preview';
import property from '../_property/Property.module.css';
import { type ListingFull, type ListingLine, placeOf, priceOf, titleOf, wordsFor } from '../_property/property-types';
import styles from './Agreement.module.css';
import type { AgreementKind } from './agreement-types';
import { KindOff, useKindOff } from './KindOff';
import { ToBroker } from './ToBroker';

/** "Broker se becho" from Home: which of the properties that are live? */
export function ChooseProperty() {
  const { messages, locale } = usePreferences();
  const { b2b, pick } = messages.agreement;
  const { role } = useMember();
  const broker = role === 'BROKER';
  /** He sells land only (Phase 7.10). */
  const developer = role === 'DEVELOPER';
  const off = useKindOff(broker ? 'BROKER_BROKER' : 'OWNER_BROKER');
  const t = developer ? pick.land : pick;
  const [items, setItems] = useState<ListingLine[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    const res = await api<{ items: ListingLine[] }>('/my-listings?status=LIVE&limit=50');
    setFailed(!res.ok);
    if (res.ok) setItems(res.data.items);
  }, []);
  useRefresh(load);
  if (off) return <KindOff />;
  if (!items) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={3} label={messages.common.loading} />;
  if (items.length === 0)
    return (
      <EmptyState
        title={t.none}
        sub={broker ? b2b.noneSub : t.noneSub}
        action={
          <Link href="/app/listings/add" className={find.goFind}>
            {developer ? messages.developerHome.sellAdd : messages.property.add}
          </Link>
        }
      />
    );
  return (
    <section className={property.card} aria-label={t.title}>
      <div className={styles.head}>
        <h2 className={property.partTitle}>{t.title}</h2>
        <p className={styles.small}>{broker ? b2b.whichSub : t.sub}</p>
      </div>
      <ul className={styles.list}>
        {items.map((l) => (
          <li key={l.id}>
            <Link href={`/app/with-broker/${l.id}`} className={enquiry.line}>
              <PropertyLine listing={l} title={titleOf(l, wordsFor(messages.property, l), locale)} />
              <Icon path={ICON.chevronRight} size={18} className={enquiry.go} />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
export function PropertyLine({ listing: l, title }: { listing: ListingLine; title: string }) {
  const { messages, locale } = usePreferences();
  return (
    <>
      <span className={enquiry.shot}>
        <Picture listing={l} />
      </span>
      <span className={enquiry.lineText}>
        <b>{title}</b>
        <span className={enquiry.lineSub}>{placeOf(l, locale)}</span>
        <span className={enquiry.price}>{priceOf(l, messages)}</span>
      </span>
    </>
  );
}

/** One property: first a broker, then the terms, then the last look (V3-5, V4-3, V4-8). Nothing is shared before the broker says yes. */
export function GiveToBroker({ id }: { id: string }) {
  const { messages, locale } = usePreferences();
  const t = messages.agreement;
  const router = useRouter();
  /** A broker gives it to as many brokers as he likes; an owner to one. */
  const kind: AgreementKind = useMember().role === 'BROKER' ? 'BROKER_BROKER' : 'OWNER_BROKER';
  const [listing, setListing] = useState<ListingFull | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    const [res, now] = await Promise.all([api<ListingFull>(`/my-listings/${id}`), kind === 'BROKER_BROKER' ? null : api<{ agreement: { id: string } | null }>(`/my-listings/${id}/broker`)]);
    // Given already: that agreement is what he looks for.
    if (now?.ok && now.data.agreement) return router.replace(`/app/agreements/${now.data.agreement.id}`);
    if ((!res.ok && res.status !== 0 && res.status < 500) || (res.ok && res.data.status !== 'LIVE')) return router.replace('/app/with-broker');
    setFailed(!res.ok);
    if (res.ok) setListing(res.data);
  }, [id, router, kind]);
  useEffect(() => void load(), [load]);
  if (!listing) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={4} label={messages.common.loading} />;

  const which = (
    <section className={`${property.card} ${enquiry.line}`} aria-label={t.glimpse}>
      <PropertyLine listing={{ ...listing, cover: listing.files.find((f) => f.kind === 'PHOTO')?.small ?? null }} title={titleOf(listing, wordsFor(messages.property, listing), locale)} />
    </section>
  );
  return <ToBroker kind={kind} purpose={listing.purpose} price={listing.price} which={which} quiet={kind === 'BROKER_BROKER' ? t.b2b.hidden : t.glimpseSub} list={`/brokers?listingId=${id}&`} send={(given) => api<{ id: string }>('/agreements', { method: 'POST', body: { listingId: id, ...given } })} />;
}
