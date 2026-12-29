'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { EmptyState } from '../../../components/EmptyState';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import look from '../../../components/property/Look.module.css';
import { PropertyLook } from '../../../components/property/PropertyLook';
import { SkeletonList } from '../../../components/Skeleton';
import { useToast } from '../../../components/Toast';
import { api } from '../../../lib/api';
import { changeKept } from '../../../lib/kept';
import { useRefresh } from '../_admin/useRefresh';
import { takeTap, type Tap } from '../_agreement/then';
import { ContactCard } from '../_enquiry/ContactCard';
import { OwnerStars } from '../_help/RateCard';
import { ReportPart } from '../_help/ReportPart';
import { useMember } from '../member-context';
import type { OpenPage } from './find-types';
import styles from './Find.module.css';
import { FoundCard } from './FoundCard';
import { SaveButton } from './Heart';
import { ShareLink } from './ShareLink';
import { useKeep } from './useKeep';

const NearServices = dynamic(() => import('../../../components/vendor/NearServices').then((m) => m.NearServices), { ssr: false });

/** One property for somebody who looks for one (P5 Kharidna): all about it, save it, about where it is, and others like it. */
export function FoundPage({ id }: { id: string }) {
  const { messages } = usePreferences();
  const f = messages.find;
  // Only a customer asks a shop in the panel; every other role looks at it on the website.
  const customer = useMember().role === 'CUSTOMER';
  const [listing, setListing] = useState<OpenPage | null>(null);
  const [failed, setFailed] = useState<'gone' | 'load' | null>(null);
  const { keep } = useKeep();
  const first = useRef(true);
  const toast = useToast();
  // Tapped on the website: it goes on here (Phase 4.5).
  const [tapped, setTapped] = useState<Tap | null>(null);
  const load = useCallback(async () => {
    const res = await api<OpenPage>(`/properties/${id}`);
    setFailed(res.ok ? null : res.status === 404 || res.status === 400 ? 'gone' : 'load');
    if (res.ok) {
      const tap = takeTap(id);
      const saveIt = tap === 'save' && !res.data.saved && !res.data.mine && (await api(`/properties/${id}/save`, { method: 'POST', body: { on: true } })).ok;
      const now = saveIt ? { ...res.data, saved: true } : res.data;
      setTapped((before) => tap ?? before);
      setListing(now);
      void keep(now);
      if (saveIt) toast(f.savedToast);
    } else if (res.status === 404) void changeKept(id, null);
    // Without internet the offline page shows what this phone has kept of it.
    else if (res.status === 0 && !navigator.onLine && first.current) window.location.reload();
    first.current = false;
  }, [id, keep, toast, f.savedToast]);
  useRefresh(load);
  // On top of "Recently viewed"; the own ones are not listed there.
  const known = listing !== null && !listing.mine;
  useEffect(() => {
    if (known) void api(`/properties/${id}/seen`, { method: 'POST', body: {} });
  }, [known, id]);

  if (failed === 'gone')
    return (
      <EmptyState
        title={f.gone}
        sub={f.goneSub}
        action={
          <Link href="/app/find" className={styles.goFind}>
            {f.title}
          </Link>
        }
      />
    );
  if (!listing) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={4} label={messages.common.loading} />;
  const save = <SaveButton id={id} saved={listing.saved} />;
  const share = (
    <ShareLink listing={listing} className="">
      {messages.site.one.share}
    </ShareLink>
  );
  return (
    <PropertyLook
      panel
      listing={listing}
      services={listing.sold ? null : <NearServices listingId={id} shopHref={(shop) => (customer ? `/app/find/vendors/${shop}` : `/vendors/${shop}`)} setupHref={customer ? (city) => `/app/home-setup?city=${city}` : null} />}
      like={listing.like.map((l) => (
        <FoundCard key={l.id} listing={l} />
      ))}
      side={
        <>
          {listing.mine || (listing.sold && !listing.asked) ? (
            <section className={look.contact}>
              <h3>{!listing.sold ? f.mine : listing.purpose === 'RENT' ? f.rentedTitle : f.soldTitle}</h3>
              <p className={look.note}>{!listing.sold ? f.mineSub : listing.like.length ? f.soldSub : f.goneSub}</p>
              <Link href={listing.mine ? `/app/listings/${id}` : '/app/find'} className={look.ask}>
                {listing.mine ? f.openMine : messages.site.one.seeMore}
              </Link>
              {listing.mine && listing.sold ? null : <div className={`${look.two} ${look.less}`}>{listing.mine ? share : save}</div>}
            </section>
          ) : (
            <ContactCard
              key={String(listing.broker)}
              listing={listing}
              start={tapped === 'number' && !listing.sold}
              about={
                <>
                  {listing.sold ? <p className={look.note}>{listing.purpose === 'RENT' ? f.rentedTitle : f.soldTitle}</p> : null}
                  {listing.rating && !listing.broker ? <OwnerStars rating={listing.rating} /> : null}
                </>
              }
            >
              <div className={`${look.two} ${look.less}`}>
                {save}
                {listing.sold ? null : share}
              </div>
              {listing.sold ? null : <ReportPart listingId={id} reported={listing.reported} start={tapped === 'report'} onDone={() => void load()} />}
            </ContactCard>
          )}
          <p className={look.money}>{messages.site.one.money}</p>
        </>
      }
    />
  );
}
