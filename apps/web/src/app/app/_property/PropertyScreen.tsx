'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Badge } from '../../../components/Chip';
import { Icon, ICON } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { dateText } from '../../../lib/date';
import { rupees } from '../../../lib/money';
import { endUnfinished } from '../../../lib/unfinished';
import { PIN } from '../_admin/MemberRows';
import { useRefresh } from '../_admin/useRefresh';
import { useMember } from '../member-context';
import { AskCard } from './AskCard';
import { Gallery } from './Gallery';
import media from './Media.module.css';
import { Papers } from './MediaStep';
import { PinMap } from './PinBox';
import { failText } from './property-errors';
import styles from './Property.module.css';
import { type ListingFull, photosOf, placeOf, priceOf, rateText, STATUS_TONE, titleOf } from './property-types';
import { Facts, Picture } from './Preview';

const PEN = 'M4 20h4l10.5-10.5a2.828 2.828 0 1 0-4-4L4 16v4M13.5 6.5l4 4';
const TWO = 'M8 10a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2zM16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2';
const BIN = 'M4 7h16M10 11v6M14 11v6M5 7l1 12a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l1-12M9 7V4h6v3';
const LOCK = 'M6 11h12v9H6zM8 11V7a4 4 0 0 1 8 0v4';

/** One property of the member: how it stands, everything about it, and what can be done with it. */
export function PropertyScreen({ id }: { id: string }) {
  const { messages, locale } = usePreferences();
  const t = messages.property;
  const router = useRouter();
  const toast = useToast();
  const customer = useMember().role === 'CUSTOMER';
  const [listing, setListing] = useState<ListingFull | null>(null);
  const [failed, setFailed] = useState<'gone' | 'load' | null>(null);
  const [asking, setAsking] = useState<'edit' | 'copy' | 'remove' | null>(null);
  const load = useCallback(async () => {
    if (!customer) return;
    const res = await api<ListingFull>(`/my-listings/${id}`);
    setFailed(res.ok ? null : res.status === 404 || res.status === 400 ? 'gone' : 'load');
    if (res.ok) setListing(res.data);
  }, [customer, id]);
  useRefresh(load);
  const away = !customer || failed === 'gone';
  useEffect(() => {
    if (away && !asking) router.replace('/app/listings');
  }, [away, asking, router]);
  if (failed === 'load' && !listing) return <LoadFailed onRetry={() => void load()} />;
  if (!listing || away) return <SkeletonList rows={4} label={messages.common.loading} />;

  const draft = listing.status === 'DRAFT';
  const edit = `/app/listings/${id}/edit`;
  const rate = rateText(listing, t);
  const photos = photosOf(listing);
  const video = listing.files.find((f) => f.kind === 'VIDEO');
  const papers = listing.files.filter((f) => f.kind === 'PDF');
  const act = async <T,>(what: string, then: (data: T) => string, done?: string): Promise<string | null> => {
    const res = await api<T>(`/my-listings/${id}/${what}`, { method: 'POST', body: {} });
    if (!res.ok) return failText(res.error.code, messages);
    if (done) toast(done);
    await endUnfinished();
    router.push(then(res.data));
    return null;
  };
  const button = (icon: string, text: string, onClick: () => void, className = '') => (
    <button type="button" className={`${styles.act} ${className}`} onClick={onClick}>
      <Icon path={icon} size={18} strokeWidth={1.9} />
      {text}
    </button>
  );
  return (
    <div className={styles.screen}>
      <div className={styles.main}>
        <section className={styles.card} aria-label={titleOf(listing, t, locale)}>
          {photos.length > 0 ? <Gallery photos={photos} /> : <Picture listing={listing} big />}
          <div className={styles.screenBody}>
            <Badge tone={STATUS_TONE[listing.status]}>{t.status[listing.status]}</Badge>
            <h2 className={styles.screenTitle}>{titleOf(listing, t, locale)}</h2>
            <p className={styles.place}>
              <Icon path={PIN} size={16} />
              {placeOf(listing, locale) || t.noPlace}
            </p>
            <p className={styles.price}>
              {priceOf(listing, messages)}
              {listing.price ? <small>{[rupees(listing.price), rate].filter(Boolean).join('  ·  ')}</small> : null}
            </p>
          </div>
        </section>
        <section className={`${styles.card} ${styles.part} ${styles.aboutCard}`}>
          <h3 className={styles.partTitle}>{t.about}</h3>
          <Facts listing={listing} />
          {listing.description ? <p className={styles.words}>{listing.description}</p> : null}
        </section>
        {video ? (
          <section className={`${styles.card} ${styles.part} ${styles.showCard}`}>
            <h3 className={styles.partTitle}>{t.files.video}</h3>
            <video src={video.url} controls playsInline preload="metadata" className={media.video} aria-label={t.files.video} />
          </section>
        ) : null}
      </div>
      <div className={styles.side}>
        <section className={`${styles.card} ${styles.part} ${styles.nowCard}`}>
          <h3 className={styles.partTitle}>{t.now[listing.status].title}</h3>
          <p className={styles.nowText}>{listing.sentAt ? fill(t.now[listing.status].sub, { d: dateText(listing.sentAt) }) : t.now[listing.status].sub}</p>
          <div className={styles.acts}>
            {draft ? (
              <Link href={edit} className={`${styles.act} ${styles.first}`}>
                {t.goOn}
                <Icon path={ICON.chevronRight} size={18} strokeWidth={2.2} />
              </Link>
            ) : (
              button(PEN, t.edit, () => setAsking('edit'))
            )}
            {button(TWO, t.copy, () => setAsking('copy'))}
            {button(BIN, t.remove, () => setAsking('remove'), styles.red)}
          </div>
        </section>
        {papers.length > 0 ? (
          <section className={`${styles.card} ${styles.part} ${styles.showCard}`}>
            <h3 className={styles.partTitle}>{t.files.papers}</h3>
            <Papers list={papers} />
            <p className={styles.private}>
              <Icon path={LOCK} size={15} />
              {t.files.papersHelp}
            </p>
          </section>
        ) : null}
        {listing.address || listing.pin ? (
          <section className={`${styles.card} ${styles.part} ${styles.lastCard}`}>
            <h3 className={styles.partTitle}>{listing.address ? t.fields.address : t.map.title}</h3>
            {listing.address ? <p className={styles.nowText}>{listing.address}</p> : null}
            {listing.pin ? (
              <>
                <PinMap pin={listing.pin} />
                <a className={styles.toMaps} href={`https://www.google.com/maps/search/?api=1&query=${listing.pin.lat},${listing.pin.lng}`} target="_blank" rel="noreferrer">
                  {t.map.google}
                  <Icon path={ICON.chevronRight} size={16} strokeWidth={2.4} />
                </a>
              </>
            ) : null}
            <p className={styles.private}>
              <Icon path={LOCK} size={15} />
              {t.addressHelp}
            </p>
          </section>
        ) : null}
      </div>
      {asking === 'edit' ? <AskCard {...t.editAsk} button={t.edit} yes={() => act('reopen', () => edit)} onClose={() => setAsking(null)} /> : null}
      {asking === 'copy' ? <AskCard {...t.copyAsk} button={t.copy} yes={() => act<{ id: string }>('copy', (d) => `/app/listings/${d.id}/edit`, t.copied)} onClose={() => setAsking(null)} /> : null}
      {asking === 'remove' ? <AskCard danger {...t.removeAsk} button={t.remove} yes={() => act('remove', () => '/app/listings', t.removed)} onClose={() => setAsking(null)} /> : null}
    </div>
  );
}
