'use client';

import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Badge } from '../../../components/Chip';
import { EmptyState } from '../../../components/EmptyState';
import { Icon } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { useToast } from '../../../components/Toast';
import { api } from '../../../lib/api';
import { changeKept } from '../../../lib/kept';
import { TICK } from '../_admin/ControlTable';
import { useRefresh } from '../_admin/useRefresh';
import { takeTap, type Tap } from '../_agreement/then';
import type { Around } from '../_property/MapView';
import { confirmedText, wordsFor } from '../_property/property-types';
import { PropertyFacts } from '../_property/PropertyView';
import property from '../_property/Property.module.css';
import { MapOnTap } from '../_property/MapOnTap';
import { useMap } from '../_property/useMap';
import { ContactCard } from '../_enquiry/ContactCard';
import { OwnerStars } from '../_help/RateCard';
import { ReportPart } from '../_help/ReportPart';
import type { OpenPage } from './find-types';
import styles from './Find.module.css';
import { FoundCard } from './FoundCard';
import { SaveButton } from './Heart';
import { ShareLink } from './ShareLink';
import { useKeep } from './useKeep';

const MapView = dynamic(() => import('../_property/MapView').then((m) => m.MapView), { ssr: false });

/** About where it is: a circle of half a kilometre, never the exact place. */
function NearMap({ near }: { near: Around }) {
  const { look, broken } = useMap();
  return <MapView look={look} view={{ lat: near.lat, lng: near.lng, zoom: 14 }} around={near} label={usePreferences().messages.find.near} still onBroken={broken} />;
}

/** One property for somebody who looks for one (P5 Kharidna): all about it, save it, about where it is, and others like it. */
export function FoundPage({ id }: { id: string }) {
  const { messages } = usePreferences();
  const f = messages.find;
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
  const t = wordsFor(messages.property, listing);
  const confirmed = listing.confirmedAt ? (
    <p className={styles.confirmed}>
      <Icon path={TICK} size={16} strokeWidth={2.4} />
      {confirmedText(listing.confirmedAt, t)}
    </p>
  ) : null;
  return (
    <div className={styles.onePage}>
      <div className={property.screen}>
        <PropertyFacts listing={listing} state={listing.sold ? <Badge tone="bad">{t.status.SOLD}</Badge> : null} />
        <div className={property.side}>
          {listing.mine || (listing.sold && !listing.asked) ? (
            <section className={`${property.card} ${property.part} ${property.nowCard}`}>
              {listing.sold ? (
                <>
                  <h3 className={property.partTitle}>{listing.purpose === 'RENT' ? f.rentedTitle : f.soldTitle}</h3>
                  <p className={property.nowText}>{f.soldSub}</p>
                </>
              ) : (
                <>
                  <h3 className={property.partTitle}>{f.mine}</h3>
                  <p className={property.nowText}>{f.mineSub}</p>
                  {confirmed}
                </>
              )}
              <div className={styles.oneActs}>
                {listing.mine ? (
                  <>
                    <Link href={`/app/listings/${id}`} className={styles.goFind}>
                      {f.openMine}
                    </Link>
                    {listing.sold ? null : <ShareLink listing={listing} />}
                  </>
                ) : (
                  <SaveButton id={id} saved={listing.saved} />
                )}
              </div>
            </section>
          ) : (
            <div className={`${styles.contact} ${property.nowCard}`}>
              <ContactCard key={String(listing.broker)} listingId={id} asked={listing.asked} broker={listing.broker} start={tapped === 'number' && !listing.sold}>
                {listing.sold ? <p className={property.nowText}>{listing.purpose === 'RENT' ? f.rentedTitle : f.soldTitle}</p> : confirmed}
                {listing.rating && !listing.broker ? <OwnerStars rating={listing.rating} /> : null}
                <div className={styles.oneActs}>
                  <SaveButton id={id} saved={listing.saved} />
                  {listing.sold ? null : <ShareLink listing={listing} />}
                </div>
              </ContactCard>
            </div>
          )}
          {listing.near ? (
            <section className={`${property.card} ${property.part} ${property.lastCard}`}>
              <h3 className={property.partTitle}>{f.near}</h3>
              <MapOnTap>
                <NearMap near={listing.near} />
              </MapOnTap>
              <p className={property.nowText}>{f.nearHelp}</p>
            </section>
          ) : null}
          {listing.mine || listing.sold ? null : <ReportPart listingId={id} reported={listing.reported} start={tapped === 'report'} onDone={() => void load()} />}
        </div>
      </div>
      {listing.like.length > 0 ? (
        <section aria-label={f.like}>
          <h2 className={styles.likeTitle}>{f.like}</h2>
          <ul className={`${styles.cards} ${styles.likes}`}>
            {listing.like.map((l) => (
              <FoundCard key={l.id} listing={l} />
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
