'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { BrokerFace } from '../../../components/broker/BrokerFace';
import { EmptyState } from '../../../components/EmptyState';
import { Icon, ICON } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { openNow, rateText, type ShopFile, type ShopHours, type ShopService, WEEK } from '../../../components/vendor/shop-look';
import { fill } from '../../../i18n/config';
import { indiaNow, minuteText, weekdayText } from '../../../lib/date';
import { PhotoCard } from '../../app/_property/PhotoCard';
import { nameIn } from '../../app/_property/property-types';
import broker from './Broker.module.css';
import property from './Property.module.css';
import site from './Site.module.css';
import { SITE_ICON } from './site-icons';
import { directoryPath } from './site-links';
import type { SiteVendorPage } from './site-types';
import { useAnswer } from './useAnswer';
import styles from './Vendor.module.css';

/** The account cannot work now, or there never was one. */
export function VendorGone() {
  const t = usePreferences().messages.site.vendors;
  return (
    <div className={`${site.wrap} ${site.page}`}>
      <h1 className="visually-hidden">{t.gone}</h1>
      <EmptyState
        title={t.gone}
        sub={t.goneSub}
        action={
          <Link href={directoryPath('vendors')} className={site.soonGo}>
            {t.back}
          </Link>
        }
      />
    </div>
  );
}

/** A shop for everybody: what it does, where and when. Only what the vendor wrote for this page; never his number. */
export function VendorScreen({ id, initial }: { id: string; initial: SiteVendorPage | null }) {
  const { messages, locale } = usePreferences();
  const t = messages.site.vendors;
  const { data: shop, failed, gone, again } = useAnswer(initial, `/site/vendors/${id}`);
  if (gone) return <VendorGone />;
  if (!shop) return <div className={`${site.wrap} ${site.page}`}>{failed ? <LoadFailed onRetry={again} /> : <SkeletonList rows={4} label={messages.common.loading} />}</div>;
  return (
    <div className={`${site.wrap} ${property.page}`}>
      <Link href={directoryPath('vendors')} className={property.back} prefetch={false}>
        <Icon path={ICON.chevronLeft} size={16} strokeWidth={2.4} />
        {t.back}
      </Link>
      <div className={`${property.under} ${shop.opensAt === null ? '' : broker.split}`}>
        <article className={broker.card} aria-labelledby="shop">
          <div className={broker.who}>
            <BrokerFace name={shop.name} photo={shop.picture} className={broker.face} />
            <div>
              <h1 id="shop">{shop.name}</h1>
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
        <Hours {...shop} />
      </div>
      <Services services={shop.services} />
      <OldWork files={shop.files} />
    </div>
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
    <section className={`${broker.card} ${styles.work}`} aria-labelledby="services">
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
    <aside className={`${broker.card} ${styles.hours}`} aria-label={t.hours}>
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
    </aside>
  );
}
