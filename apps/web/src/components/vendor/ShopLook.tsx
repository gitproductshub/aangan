'use client';

import { type ReactNode, useEffect, useState } from 'react';
import broker from '../../app/(site)/_site/Broker.module.css';
import { SITE_ICON } from '../../app/(site)/_site/site-icons';
import type { SiteVendorPage } from '../../app/(site)/_site/site-types';
import styles from '../../app/(site)/_site/Vendor.module.css';
import { PhotoCard } from '../../app/app/_property/PhotoCard';
import { nameIn } from '../../app/app/_property/property-types';
import { fill } from '../../i18n/config';
import { indiaNow, minuteText, weekdayText } from '../../lib/date';
import { BrokerFace } from '../broker/BrokerFace';
import { Icon } from '../icons';
import { usePreferences } from '../PreferencesProvider';
import { PlaceMap } from '../property/PlaceMap';
import { ShopMarks } from './ShopMarks';
import { ShopReviews } from './ShopReviews';
import { openNow, rateText, type ShopFile, type ShopHours, type ShopService, WEEK } from './shop-look';

/**
 * The page of a shop (P6; Phase 8.1 to 8.3), the same on the website and in the panel of a customer: only what the vendor wrote for it.
 * `side`: how to reach it, the only thing that is not the same.
 */
export function ShopLook({ shop, panel = false, side }: { shop: SiteVendorPage; panel?: boolean; side: ReactNode }) {
  const { messages, locale } = usePreferences();
  const t = messages.site.vendors;
  const Name = panel ? 'h2' : 'h1';
  return (
    <>
      <div className={styles.split}>
        <article className={broker.card} aria-labelledby="shop">
          <div className={broker.who}>
            <BrokerFace name={shop.name} photo={shop.picture} className={broker.face} />
            <div>
              <Name id="shop">{shop.name}</Name>
              <ShopMarks verified={shop.verified} rating={shop.rating} />
              {shop.city ? (
                <p>
                  <Icon path={SITE_ICON.pin} size={16} />
                  {shop.city}
                </p>
              ) : null}
              <ul className={styles.kinds}>
                {shop.categories.map((c) => (
                  <li key={c.en}>{nameIn(c, locale)}</li>
                ))}
              </ul>
            </div>
          </div>
          {shop.address ? (
            <dl className={broker.facts}>
              <div>
                <dt>{t.address}</dt>
                <dd>{shop.address}</dd>
              </div>
            </dl>
          ) : null}
          <section className={broker.areas} aria-label={t.works}>
            <h2>{t.works}</h2>
            <ul>{shop.areas.length ? shop.areas.map((a) => <li key={a.en}>{nameIn(a, locale)}</li>) : <li>{shop.city ? fill(t.wholeOf, { c: shop.city }) : t.whole}</li>}</ul>
          </section>
        </article>
        <aside className={styles.side}>
          {side}
          <Hours {...shop} />
        </aside>
        <Services services={shop.services} />
      </div>
      <OldWork files={shop.files} />
      <section className={`${broker.card} ${styles.work}`} aria-labelledby="said">
        <h2 id="said">{t.said}</h2>
        <ShopReviews reviews={shop.reviews} />
        <p className={styles.about}>{t.saidSub}</p>
      </section>
      {shop.pin ? (
        <section className={`${broker.card} ${styles.work}`} aria-labelledby="place">
          <h2 id="place">{t.map}</h2>
          <PlaceMap pin={shop.pin} panel={panel} label={t.map} className={styles.map} />
        </section>
      ) : null}
    </>
  );
}

const FIRST_SERVICES = 8;
const FIRST_PHOTOS = 12;

/** What the shop sells or does, with its rates (P6; Phase 8.2). A tap on a photo makes it big. */
function Services({ services }: { services: ShopService[] }) {
  const { messages } = usePreferences();
  const t = messages.site.vendors;
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  if (services.length === 0) return null;
  const seen = all ? services : services.slice(0, FIRST_SERVICES);
  const photos = seen.flatMap((s) => (s.picture ? [{ id: s.id, url: s.picture, width: null, height: null }] : []));
  return (
    <section className={`${broker.card} ${styles.work} ${styles.offers}`} aria-labelledby="services">
      <h2 id="services">{t.services}</h2>
      <ul className={styles.services}>
        {seen.map((s) => (
          <li key={s.id}>
            {s.photo ? (
              <button type="button" className={styles.servicePhoto} aria-label={fill(t.photoOf, { n: s.name })} onClick={() => setOpen(s.id)}>
                <img src={s.photo} alt="" loading="lazy" />
              </button>
            ) : null}
            <div>
              <h3>{s.name}</h3>
              <p className={styles.rate}>{rateText(s, t)}</p>
              {s.about ? <p className={styles.about}>{s.about}</p> : null}
            </div>
          </li>
        ))}
      </ul>
      {seen.length < services.length ? (
        <button type="button" className={styles.more} onClick={() => setAll(true)}>
          {fill(t.more, { n: services.length })}
        </button>
      ) : null}
      {open ? <PhotoCard photos={photos} at={photos.findIndex((p) => p.id === open)} onAt={(at) => setOpen(photos[at]?.id ?? null)} onClose={() => setOpen(null)} zoom={{ more: messages.site.one.zoomIn, less: messages.site.one.zoomOut }} /> : null}
    </section>
  );
}

/** Photos and videos of what the shop has done (P6 Portfolio; Phase 8.2). */
function OldWork({ files }: { files: ShopFile[] }) {
  const { messages } = usePreferences();
  const t = messages.site.vendors;
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  if (files.length === 0) return null;
  const photos = files.filter((f) => f.kind === 'PHOTO');
  const seen = all ? photos : photos.slice(0, FIRST_PHOTOS);
  return (
    <section className={`${broker.card} ${styles.work}`} aria-labelledby="work">
      <h2 id="work">{t.oldWork}</h2>
      {seen.length ? (
        <ul className={styles.photos}>
          {seen.map((p, i) => (
            <li key={p.id}>
              <button type="button" aria-label={fill(messages.property.files.photoOf, { n: i + 1 })} onClick={() => setOpen(i)}>
                <img src={p.small ?? p.url} alt="" loading="lazy" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {seen.length < photos.length ? (
        <button type="button" className={styles.more} onClick={() => setAll(true)}>
          {fill(t.morePhotos, { n: photos.length })}
        </button>
      ) : null}
      {photos.length < files.length ? (
        <div className={styles.films}>
          {files
            .filter((f) => f.kind === 'VIDEO')
            .map((v) => (
              <video key={v.id} src={v.url} controls playsInline preload="metadata" aria-label={messages.property.files.video} />
            ))}
        </div>
      ) : null}
      {open !== null ? <PhotoCard photos={photos} at={open} onAt={setOpen} onClose={() => setOpen(null)} zoom={{ more: messages.site.one.zoomIn, less: messages.site.one.zoomOut }} /> : null}
    </section>
  );
}

/** The week of the shop, today in bold, and whether it is open now (in India). */
function Hours({ opensAt, closesAt, closedDays }: ShopHours) {
  const { messages, locale } = usePreferences();
  const t = messages.site.vendors;
  // Only the screen knows "now": a page made a minute ago would say something else.
  const [now, setNow] = useState<ReturnType<typeof indiaNow> | null>(null);
  useEffect(() => {
    setNow(indiaNow());
    const timer = window.setInterval(() => setNow(indiaNow()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  if (opensAt === null || closesAt === null) return null;
  const open = now && openNow({ opensAt, closesAt, closedDays }, now);
  return (
    <section className={`${broker.card} ${styles.hours}`} aria-label={t.hours}>
      <div>
        <h2>{t.hours}</h2>
        {open === null ? null : (
          <span className={styles.now} data-open={open}>
            {open ? t.openNow : t.closedNow}
          </span>
        )}
      </div>
      <dl>
        {WEEK.map((d) => (
          <div key={d} data-today={now?.weekday === d || undefined}>
            <dt>{weekdayText(d, locale)}</dt>
            <dd>{closedDays.includes(d) ? t.shut : fill(t.fromTo, { a: minuteText(opensAt), b: minuteText(closesAt) })}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
