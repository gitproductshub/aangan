'use client';

import { listingFacts } from '@aangan/validation';
import dynamic from 'next/dynamic';
import type { ReactNode } from 'react';
import { kindIcon, SITE_ICON } from '../../app/(site)/_site/site-icons';
import { MapOnTap } from '../../app/app/_property/MapOnTap';
import type { Around } from '../../app/app/_property/MapView';
import { confirmedText, depositOf, factsOf, headOf, listerOf, nameIn, placeOf, rateText, wordsFor } from '../../app/app/_property/property-types';
import { useMap } from '../../app/app/_property/useMap';
import { fill } from '../../i18n/config';
import { dateText } from '../../lib/date';
import { priceText, rupees } from '../../lib/money';
import { Icon } from '../icons';
import { usePreferences } from '../PreferencesProvider';
import styles from './Look.module.css';
import { Photos } from './Photos';
import type { Looked } from './property-look';
import { Tiles } from './PropertyTile';
import tile from './Tile.module.css';

const MapView = dynamic(() => import('../../app/app/_property/MapView').then((m) => m.MapView), { ssr: false });

const PAPER = 'M14 3v4a1 1 0 0 0 1 1h4M17 21H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7l5 5v11a2 2 0 0 1-2 2zM9 13h6M9 17h4';
const STAR = 'M12 3l2.6 5.3l5.9.9l-4.3 4.1l1 5.8L12 16.4l-5.2 2.7l1-5.8L3.5 9.2l5.9-.9z';
const TREND = 'M3 7l6 6l4-4l8 8M21 11v6h-6';

/** About where it is: a circle of half a kilometre, never the exact place. */
function NearMap({ near, panel }: { near: Around; panel: boolean }) {
  const { look, broken } = useMap(undefined, panel ? '/map/look' : '/site/map-look');
  return <MapView look={look} view={{ lat: near.lat, lng: near.lng, zoom: 14 }} around={near} label={usePreferences().messages.find.near} still onBroken={broken} />;
}

/** One card of the page, with its picture and its title. */
export function Part({ icon, title, sub = true, children }: { icon: string; title: string; /** Its page has a heading of its own on top (every panel). */ sub?: boolean; children: ReactNode }) {
  const Title = sub ? 'h3' : 'h2';
  return (
    <section className={styles.part}>
      <div className={styles.partHead}>
        <span aria-hidden="true">
          <Icon path={icon} size={18} />
        </span>
        <Title>{title}</Title>
      </div>
      {children}
    </section>
  );
}

interface Look {
  listing: Looked;
  /** In a panel: beside its menu, under its own heading. */
  panel?: boolean;
  /** It stands in a column of another page. */
  narrow?: boolean;
  /** How an own property stands: before "For sale". */
  state?: ReactNode;
  /** The card beside it: whom to ask, or what can be done. */
  side: ReactNode;
  /** An own property, or one to check: on a phone that card comes before the details. */
  sideFirst?: boolean;
  /** Only for its owner and Super Admin: papers, the full address. */
  children?: ReactNode;
  /** Shops near it (Phase 8.6), before the similar ones. */
  services?: ReactNode;
  /** Similar properties, as cards in `<li>`. */
  like?: ReactNode[];
}

/**
 * The page of one property (Website-LOCKED.dc.html): the same on the website and in the panel of every role (owner rule 26/12/2026). What a role may do
 * with it comes from outside: `side`, `state` and `children`.
 */
export function PropertyLook({ listing, panel = false, narrow = false, state, side, sideFirst = false, children, services, like = [] }: Look) {
  const { messages, locale } = usePreferences();
  const { site: s, find: f } = messages;
  const t = wordsFor(messages.property, listing);
  const rent = listing.purpose === 'RENT';
  const money = (n: number) => (rent ? fill(s.aMonth, { p: rupees(n) }) : priceText(n, s.money));
  const under = [rent || !listing.price ? null : rupees(listing.price), rateText(listing, t), depositOf(listing, t)].filter(Boolean).join('  ·  ');
  const facts = factsOf(listing, listingFacts(listing), t).filter((e) => e.field !== 'amenities');
  const by = listerOf(listing.by);
  const Name = panel ? 'h2' : 'h1';
  const Title = panel ? 'h3' : 'h2';
  const split = [styles.split, panel && styles.panel, narrow && styles.narrow, sideFirst && styles.sideFirst].filter(Boolean).join(' ');
  return (
    <>
      <div className={split}>
        <div className={styles.main}>
          <Photos files={listing.files} icon={kindIcon(listing.typeId, listing.form)} />
          <section className={styles.head}>
            <div className={styles.name}>
              <div className={styles.badges}>
                {state}
                <span className={listing.sold ? styles.sold : styles.mode}>{listing.sold ? t.status.SOLD : rent ? s.forRent : s.forSale}</span>
                {listing.type ? <span className={styles.kind}>{nameIn(listing.type, locale)}</span> : null}
                {listing.negotiating && !listing.sold ? <span className={styles.talks}>{t.deal.talksChip}</span> : null}
              </div>
              <Name>{headOf(listing, messages, locale)}</Name>
              <p className={styles.place}>
                <Icon path={SITE_ICON.pin} size={16} />
                {placeOf(listing, locale) || t.noPlace}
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
              {by ? <span className={tile.by}>{s.listedBy[by]}</span> : null}
              {under ? <p className={styles.under}>{under}</p> : null}
            </div>
          </section>
          {facts.length ? (
            <>
              <Title className={styles.title}>{s.one.details}</Title>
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
            <Part sub={panel} icon={PAPER} title={s.one.aboutProp}>
              <p className={styles.words}>{listing.description}</p>
            </Part>
          ) : null}
          {listing.amenities?.length ? (
            <Part sub={panel} icon={STAR} title={s.one.amen}>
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
            <Part sub={panel} icon={SITE_ICON.pin} title={f.near}>
              <div className={styles.map}>
                <MapOnTap>
                  <NearMap near={listing.near} panel={panel} />
                </MapOnTap>
                <p>{f.nearHelp}</p>
              </div>
            </Part>
          ) : null}
          {listing.prices?.length ? (
            <Part sub={panel} icon={TREND} title={s.one.history}>
              <ol className={styles.history}>
                {listing.prices.map((p, i, all) => (
                  <li key={p.at}>
                    <span>
                      {i === 0 ? s.one.listed : i === all.length - 1 ? s.one.now : null}
                      <time dateTime={p.at}>{dateText(p.at)}</time>
                    </span>
                    <b>{money(p.price)}</b>
                  </li>
                ))}
              </ol>
            </Part>
          ) : null}
          {children}
        </div>
        {side ? <aside className={styles.side}>{side}</aside> : null}
      </div>
      {services}
      {like.length ? (
        <section aria-labelledby="similar">
          <h2 id="similar" className={styles.similar}>
            {s.one.similar}
          </h2>
          <Tiles panel={panel}>{like}</Tiles>
        </section>
      ) : null}
    </>
  );
}
