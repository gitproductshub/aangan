'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import type { MouseEvent, ReactNode } from 'react';
import { listingFacts } from '@aangan/validation';
import { EmptyState } from '../../../components/EmptyState';
import { Icon, ICON } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { UnfinishedGuard } from '../../../components/UnfinishedGuard';
import { fill } from '../../../i18n/config';
import { dateText } from '../../../lib/date';
import { priceText, rupees } from '../../../lib/money';
import { rememberTap, type Tap } from '../../app/_agreement/then';
import { ShareLink } from '../../app/_find/ShareLink';
import { MapOnTap } from '../../app/_property/MapOnTap';
import type { Around } from '../../app/_property/MapView';
import { confirmedText, depositOf, factsOf, nameIn, placeOf, rateText, wordsFor } from '../../app/_property/property-types';
import { useMap } from '../../app/_property/useMap';
import styles from './Property.module.css';
import { PropertyCard } from './PropertyCard';
import site from './Site.module.css';
import { SITE_ICON } from './site-icons';
import { SitePhotos } from './SitePhotos';
import { headOf } from './site-links';
import type { SiteProperty } from './site-types';
import { useAnswer } from './useAnswer';
import { useOwn } from './useOwn';

const MapView = dynamic(() => import('../../app/_property/MapView').then((m) => m.MapView), { ssr: false });

const PAPER = 'M14 3v4a1 1 0 0 0 1 1h4M17 21H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7l5 5v11a2 2 0 0 1-2 2zM9 13h6M9 17h4';
const STAR = 'M12 3l2.6 5.3l5.9.9l-4.3 4.1l1 5.8L12 16.4l-5.2 2.7l1-5.8L3.5 9.2l5.9-.9z';
const CALL = 'M5 4h4l2 5l-2.5 1.5a11 11 0 0 0 5 5l1.5-2.5l5 2v4a2 2 0 0 1-2 2a16 16 0 0 1-15-15a2 2 0 0 1 2-2';
const WHATSAPP = 'M3 21l1.65-3.8a9 9 0 1 1 3.4 2.9l-5.05.9';
const TREND = 'M3 7l6 6l4-4l8 8M21 11v6h-6';
const PERSON = 'M8 7a4 4 0 1 0 8 0a4 4 0 0 0-8 0M6 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2';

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

function NearMap({ near }: { near: Around }) {
  const { look, broken } = useMap(undefined, '/site/map-look');
  return <MapView look={look} view={{ lat: near.lat, lng: near.lng, zoom: 14 }} around={near} label={usePreferences().messages.find.near} still onBroken={broken} />;
}

function Part({ icon, title, children }: { icon: string; title: string; children: ReactNode }) {
  return (
    <section className={styles.part}>
      <div className={styles.partHead}>
        <span aria-hidden="true">
          <Icon path={icon} size={18} />
        </span>
        <h2>{title}</h2>
      </div>
      {children}
    </section>
  );
}

/** The page of one property without a login (Website-LOCKED.dc.html; Phase 4.4). Who it belongs to is told only after the login. */
export function PropertyScreen({ id, initial, loggedIn }: { id: string; initial: SiteProperty | null; loggedIn: boolean }) {
  const { messages, locale } = usePreferences();
  const { data: listing, failed, gone, again } = useAnswer(initial, `/site/properties/${id}`);
  const { own, save } = useOwn(id, loggedIn);
  if (gone) return <PropertyGone />;
  if (!listing) return <div className={`${site.wrap} ${site.page}`}>{failed ? <LoadFailed onRetry={again} /> : <SkeletonList rows={5} label={messages.common.loading} />}</div>;

  const { site: s, find: f } = messages;
  const t = wordsFor(messages.property, listing);
  const rent = listing.purpose === 'RENT';
  const money = (n: number) => (rent ? fill(s.aMonth, { p: rupees(n) }) : priceText(n, s.money));
  const under = [rent || !listing.price ? null : rupees(listing.price), rateText(listing, t), depositOf(listing, t)].filter(Boolean).join('  ·  ');
  const facts = factsOf(listing, listingFacts(listing), t).filter((e) => e.field !== 'amenities');
  const by = listing.by && (listing.by === 'STAFF' || listing.by === 'SUPER_ADMIN' ? 'AANGAN' : listing.by);
  // In the panel, after the login if need be, it goes on with what was tapped here.
  const go = (tap: Tap) => ({ href: `/app/find/${id}`, prefetch: false, onClick: () => rememberTap(id, tap) });
  return (
    <div className={`${site.wrap} ${styles.page}`}>
      <Link href="/properties" className={styles.back} onClick={backToResults} prefetch={false}>
        <Icon path={ICON.chevronLeft} size={16} strokeWidth={2.4} />
        {s.one.backTo}
      </Link>
      <div className={styles.split}>
        <div className={styles.main}>
          <SitePhotos listing={listing} />
          <section className={styles.head}>
            <div className={styles.name}>
              <div className={styles.badges}>
                <span className={listing.sold ? styles.sold : styles.mode}>{listing.sold ? t.status.SOLD : rent ? s.forRent : s.forSale}</span>
                {listing.type ? <span>{nameIn(listing.type, locale)}</span> : null}
                {listing.negotiating && !listing.sold ? <span className={styles.talks}>{t.deal.talksChip}</span> : null}
              </div>
              <h1>{headOf(listing, messages, locale)}</h1>
              <p className={styles.place}>
                <Icon path={SITE_ICON.pin} size={16} />
                {placeOf(listing, locale)}
              </p>
              {listing.confirmedAt && !listing.sold ? (
                <p className={styles.confirmed}>
                  <Icon path={SITE_ICON.tick} size={14} strokeWidth={3} />
                  {confirmedText(listing.confirmedAt, t)}
                </p>
              ) : null}
            </div>
            <div className={styles.price}>
              <div>
                <p>{s.one.priceLabel}</p>
                <p>{listing.price ? money(listing.price) : t.priceOpen}</p>
              </div>
              {by ? <span className={site.by}>{s.listedBy[by]}</span> : null}
              {under ? <p className={styles.under}>{under}</p> : null}
            </div>
          </section>
          {facts.length ? (
            <>
              <h2 className={styles.title}>{s.one.details}</h2>
              <dl className={styles.facts}>
                {facts.map((e) => (
                  <div key={e.field} className={e.field === 'school' || e.field === 'hospital' ? styles.long : undefined}>
                    <dt>{e.label}</dt>
                    <dd>{e.value}</dd>
                  </div>
                ))}
              </dl>
            </>
          ) : null}
          {listing.description ? (
            <Part icon={PAPER} title={s.one.aboutProp}>
              <p className={styles.words}>{listing.description}</p>
            </Part>
          ) : null}
          {listing.amenities.length ? (
            <Part icon={STAR} title={s.one.amen}>
              <ul className={styles.amenities}>
                {listing.amenities.map((a) => (
                  <li key={a}>
                    <Icon path={SITE_ICON.tick} size={12} strokeWidth={3} />
                    {t.amenity[a]}
                  </li>
                ))}
              </ul>
            </Part>
          ) : null}
          {listing.near ? (
            <Part icon={SITE_ICON.pin} title={f.near}>
              <div className={styles.map}>
                <MapOnTap>
                  <NearMap near={listing.near} />
                </MapOnTap>
                <p>{f.nearHelp}</p>
              </div>
            </Part>
          ) : null}
          {listing.prices.length ? (
            <Part icon={TREND} title={s.one.history}>
              <ol className={styles.history}>
                {listing.prices.map((p, i) => (
                  <li key={p.at}>
                    <span>
                      {i === 0 ? s.one.listed : i === listing.prices.length - 1 ? s.one.now : null}
                      <time dateTime={p.at}>{dateText(p.at)}</time>
                    </span>
                    <b>{money(p.price)}</b>
                  </li>
                ))}
              </ol>
            </Part>
          ) : null}
        </div>
        <aside className={styles.side}>
          <div className={styles.contact}>
            {listing.sold ? (
              <>
                <h2>{rent ? f.rentedTitle : f.soldTitle}</h2>
                <p className={styles.note}>{listing.like.length ? f.soldSub : f.goneSub}</p>
                <Link href="/properties" className={styles.ask}>
                  {s.one.seeMore}
                </Link>
              </>
            ) : own?.mine ? (
              <>
                <h2>{f.mine}</h2>
                <p className={styles.note}>{f.mineSub}</p>
                <Link href={`/app/listings/${id}`} prefetch={false} className={styles.ask}>
                  {f.openMine}
                </Link>
              </>
            ) : (
              <>
                <div className={styles.person}>
                  <span aria-hidden="true">
                    <Icon path={PERSON} size={24} />
                  </span>
                  <div>
                    <p>{s.one.by}</p>
                    <p>{by === 'AANGAN' ? 'Aangan' : by ? messages.panel.role[by] : null}</p>
                    {loggedIn ? null : <span>{s.one.nameLater}</span>}
                  </div>
                </div>
                <hr />
                <div className={styles.two}>
                  <Link {...go('number')} className={styles.call}>
                    <Icon path={CALL} size={18} />
                    {s.call}
                  </Link>
                  <Link {...go('number')} className={styles.whatsapp}>
                    <Icon path={WHATSAPP} size={18} />
                    {s.whatsapp}
                  </Link>
                </div>
                <p className={styles.note}>{own?.asked ? s.one.asked : s.one.maskNote}</p>
                <Link {...go('number')} className={styles.ask}>
                  {own?.asked ? messages.enquiry.openNumber : s.one.enquire}
                </Link>
                <div className={`${styles.two} ${styles.less}`}>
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
                <Link {...go('report')} className={styles.report}>
                  {s.one.report}
                </Link>
              </>
            )}
          </div>
          <p className={styles.money}>{s.one.money}</p>
        </aside>
      </div>
      {listing.like.length ? (
        <section aria-labelledby="similar">
          <h2 id="similar" className={styles.similar}>
            {s.one.similar}
          </h2>
          <div className={site.cards}>
            {listing.like.map((l) => (
              <PropertyCard key={l.id} line={l} />
            ))}
          </div>
        </section>
      ) : null}
      <UnfinishedGuard />
    </div>
  );
}
