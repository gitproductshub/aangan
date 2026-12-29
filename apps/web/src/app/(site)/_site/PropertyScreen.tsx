'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import type { MouseEvent } from 'react';
import { EmptyState } from '../../../components/EmptyState';
import { Icon, ICON } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { CALL, Lister, WHATSAPP } from '../../../components/property/Lister';
import look from '../../../components/property/Look.module.css';
import { PropertyLook } from '../../../components/property/PropertyLook';
import { PropertyTile } from '../../../components/property/PropertyTile';
import { SkeletonList } from '../../../components/Skeleton';
import { UnfinishedGuard } from '../../../components/UnfinishedGuard';
import { rememberTap, type Tap } from '../../app/_agreement/then';
import { ShareLink } from '../../app/_find/ShareLink';
import styles from './Property.module.css';
import site from './Site.module.css';
import type { SiteProperty } from './site-types';
import { useAnswer } from './useAnswer';
import { useOwn } from './useOwn';

const NearServices = dynamic(() => import('../../../components/vendor/NearServices').then((m) => m.NearServices), { ssr: false });

/** To the results as they were left, when they are the page before; else to the first page of them. */
function backToResults(e: MouseEvent): void {
  const nav = (window as { navigation?: { currentEntry: { index: number } | null; entries(): { url: string | null }[] } }).navigation;
  const before = nav?.currentEntry && nav.entries()[nav.currentEntry.index - 1]?.url;
  if (!before || new URL(before).pathname !== '/properties') return;
  e.preventDefault();
  window.history.back();
}

/** It was sold more than 30 days ago, taken away, or never there (V3-6). */
export function PropertyGone() {
  const { find: f, site: t } = usePreferences().messages;
  return (
    <div className={`${site.wrap} ${site.page}`}>
      <h1 className="visually-hidden">{f.gone}</h1>
      <EmptyState
        title={f.gone}
        sub={f.goneSub}
        action={
          <Link href="/properties" className={site.soonGo}>
            {t.one.seeMore}
          </Link>
        }
      />
    </div>
  );
}

/** The page of one property without a login (Website-LOCKED.dc.html; Phase 4.4). Who it belongs to is told only after the login. */
export function PropertyScreen({ id, initial, loggedIn }: { id: string; initial: SiteProperty | null; loggedIn: boolean }) {
  const { messages } = usePreferences();
  const { data: listing, failed, gone, again } = useAnswer(initial, `/site/properties/${id}`);
  const { own, save } = useOwn(id, loggedIn);
  if (gone) return <PropertyGone />;
  if (!listing) return <div className={`${site.wrap} ${site.page}`}>{failed ? <LoadFailed onRetry={again} /> : <SkeletonList rows={5} label={messages.common.loading} />}</div>;

  const { site: s, find: f } = messages;
  const rent = listing.purpose === 'RENT';
  // In the panel, after the login if need be, it goes on with what was tapped here.
  const go = (tap: Tap) => ({ href: `/app/find/${id}`, prefetch: false, onClick: () => rememberTap(id, tap) });
  return (
    <div className={`${site.wrap} ${styles.page}`}>
      <Link href="/properties" className={styles.back} onClick={backToResults} prefetch={false}>
        <Icon path={ICON.chevronLeft} size={16} strokeWidth={2.4} />
        {s.one.backTo}
      </Link>
      <div className={styles.under}>
        <PropertyLook
          listing={listing}
          services={listing.sold ? null : <NearServices listingId={id} shopHref={(shop) => `/vendors/${shop}`} setupHref={(city) => `/home-setup?city=${city}`} />}
          like={listing.like.map((l) => (
            <li key={l.id}>
              <PropertyTile line={l} href={`/property/${l.id}`} />
            </li>
          ))}
          side={
            <>
              <div className={look.contact}>
                {listing.sold ? (
                  <>
                    <h2>{rent ? f.rentedTitle : f.soldTitle}</h2>
                    <p className={look.note}>{listing.like.length ? f.soldSub : f.goneSub}</p>
                    <Link href="/properties" className={look.ask}>
                      {s.one.seeMore}
                    </Link>
                  </>
                ) : own?.mine ? (
                  <>
                    <h2>{f.mine}</h2>
                    <p className={look.note}>{f.mineSub}</p>
                    <Link href={`/app/listings/${id}`} prefetch={false} className={look.ask}>
                      {f.openMine}
                    </Link>
                  </>
                ) : (
                  <>
                    <Lister by={listing.by}>{loggedIn ? null : <span>{s.one.nameLater}</span>}</Lister>
                    <hr />
                    <div className={look.two}>
                      <Link {...go('number')} className={look.call}>
                        <Icon path={CALL} size={18} />
                        {s.call}
                      </Link>
                      <Link {...go('number')} className={look.whatsapp}>
                        <Icon path={WHATSAPP} size={18} />
                        {s.whatsapp}
                      </Link>
                    </div>
                    <p className={look.note}>{own?.asked ? s.one.asked : s.one.maskNote}</p>
                    <Link {...go('number')} className={look.ask}>
                      {own?.asked ? messages.enquiry.openNumber : s.one.enquire}
                    </Link>
                    <div className={`${look.two} ${look.less}`}>
                      {own ? (
                        <button type="button" aria-pressed={own.saved} onClick={save}>
                          {own.saved ? `♥ ${f.isSaved}` : `♡ ${s.one.save}`}
                        </button>
                      ) : (
                        <Link {...go('save')}>♡ {s.one.save}</Link>
                      )}
                      <ShareLink listing={listing} className="">
                        {s.one.share}
                      </ShareLink>
                    </div>
                    <Link {...go('report')} className={look.report}>
                      {s.one.report}
                    </Link>
                  </>
                )}
              </div>
              <p className={look.money}>{s.one.money}</p>
            </>
          }
        />
      </div>
      <UnfinishedGuard />
    </div>
  );
}
