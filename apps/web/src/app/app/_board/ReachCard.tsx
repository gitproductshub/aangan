'use client';

import Link from 'next/link';
import { useCallback, useState } from 'react';
import { Button } from '../../../components/Button';
import { Icon } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { ADD_ICON, initials } from '../../../lib/panel-nav';
import { InfoCard } from '../_admin/InfoCard';
import { useRefresh } from '../_admin/useRefresh';
import { type CustomerLine, wantsOf } from '../_customers/customer-types';
import { PHONE, WHATSAPP } from '../_enquiry/ContactLinks';
import { ShareLink } from '../_find/ShareLink';
import { FORM_ICON, type ListingLine, placeOf, titleOf, wordsFor } from '../_property/property-types';
import styles from './Board.module.css';

export const SHARE = 'M6 15a3 3 0 1 0 0-6a3 3 0 0 0 0 6zM18 9a3 3 0 1 0 0-6a3 3 0 0 0 0 6zM18 21a3 3 0 1 0 0-6a3 3 0 0 0 0 6zM8.700 10.700l6.600-3.400M8.700 13.300l6.600 3.400';
export type Reach = 'call' | 'whatsapp' | 'share';
const SHOWN = 10;

/** One tap from Home: call or write to one of the newest customers, or send his page or a Live property. The card itself changes nothing. */
export function ReachCard({ what, onClose }: { what: Reach; onClose: () => void }) {
  return what === 'share' ? <ShareCard onClose={onClose} /> : <PeopleCard what={what} onClose={onClose} />;
}

/** Loads when the card opens; `failed` = only when nothing is there yet. */
function useOnce<T>(path: string) {
  const [data, setData] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    const res = await api<T>(path);
    setFailed(!res.ok);
    if (res.ok) setData(res.data);
  }, [path]);
  useRefresh(load);
  return { data, wait: failed ? <LoadFailed onRetry={() => void load()} /> : null };
}

function PeopleCard({ what, onClose }: { what: 'call' | 'whatsapp'; onClose: () => void }) {
  const { messages, locale } = usePreferences();
  const t = messages.brokerHome;
  const { data, wait } = useOnce<{ items: CustomerLine[] }>(`/broker/customers?limit=${SHOWN}`);
  const people = data?.items.filter((c) => c.phone);
  const title = what === 'call' ? t.callWho : t.whatsappWho;
  const none = people?.length === 0;
  return (
    <InfoCard
      mark={<Icon path={what === 'call' ? PHONE : WHATSAPP} size={24} />}
      name={title}
      under={<p className={styles.reachSub}>{none ? t.nobody : t.newest}</p>}
      facts={null}
      onClose={onClose}
    >
      {people ? (
        <ul className={styles.reach}>
          {people.map((c) => (
            <li key={c.id}>
              <a href={what === 'call' ? `tel:+91${c.phone}` : `https://wa.me/91${c.phone}`} {...(what === 'call' ? {} : { target: '_blank', rel: 'noopener noreferrer' })}>
                <span className={styles.face}>{initials(c.name)}</span>
                <span className={styles.personText}>
                  <b>{c.name}</b>
                  <span>{wantsOf(c, messages, locale)}</span>
                </span>
                <span className={styles.reachIcon}>
                  <Icon path={what === 'call' ? PHONE : WHATSAPP} size={19} strokeWidth={1.9} />
                </span>
              </a>
            </li>
          ))}
        </ul>
      ) : (
        (wait ?? <SkeletonList rows={3} label={messages.common.loading} />)
      )}
      <Link href={none ? '/app/customers/add' : '/app/customers'}>
        <Button fullWidth variant={none ? 'primary' : 'secondary'} tabIndex={-1}>
          {none ? messages.book.add : t.allCustomers}
        </Button>
      </Link>
    </InfoCard>
  );
}

function ShareCard({ onClose }: { onClose: () => void }) {
  const { messages, locale } = usePreferences();
  const t = messages.brokerHome;
  const mine = useOnce<{ items: ListingLine[] }>(`/my-listings?status=LIVE&limit=${SHOWN}`);
  const profile = useOnce<{ name: string; publicId: string | null }>('/broker/profile');
  const page = profile.data;
  const row = (icon: string, name: string, sub: string) => (
    <>
      <span className={styles.face}>
        <Icon path={icon} size={20} strokeWidth={1.9} />
      </span>
      <span className={styles.personText}>
        <b>{name}</b>
        <span>{sub}</span>
      </span>
    </>
  );
  const go = (
    <span className={styles.reachIcon}>
      <Icon path={WHATSAPP} size={19} strokeWidth={1.8} />
    </span>
  );
  return (
    <InfoCard mark={<Icon path={SHARE} size={24} />} name={t.shareWhat} under={<p className={styles.reachSub}>{t.shareSub}</p>} facts={null} onClose={onClose}>
      {page && mine.data ? (
        <ul className={styles.reach}>
          <li>
            {page.publicId ? (
              <a href={`https://wa.me/?text=${encodeURIComponent(fill(t.myPageText, { n: page.name, l: `${window.location.origin}/brokers/${page.publicId}` }))}`} target="_blank" rel="noopener noreferrer">
                {row(ADD_ICON.customer, t.myPage, page.name)}
                {go}
              </a>
            ) : (
              <Link href="/app/profile">
                <span className={styles.personText}>
                  <b>{t.myPage}</b>
                  <span className={styles.wrap}>{t.pageNot}</span>
                </span>
              </Link>
            )}
          </li>
          {mine.data.items.map((l) => (
            <li key={l.id}>
              <ShareLink listing={l} className={styles.shareLine}>
                {row(FORM_ICON[l.form ?? 'OTHER'], titleOf(l, wordsFor(messages.property, l), locale), placeOf(l, locale))}
                {go}
              </ShareLink>
            </li>
          ))}
        </ul>
      ) : (
        (profile.wait ?? mine.wait ?? <SkeletonList rows={3} label={messages.common.loading} />)
      )}
    </InfoCard>
  );
}
