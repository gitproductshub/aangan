'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useState } from 'react';
import { Badge } from '../../../components/Chip';
import { EmptyState } from '../../../components/EmptyState';
import { Icon, ICON } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { api } from '../../../lib/api';
import { dateText, timeText } from '../../../lib/date';
import { initials } from '../../../lib/panel-nav';
import { endUnfinished } from '../../../lib/unfinished';
import styles from '../_property/Property.module.css';
import { Act, PropertyView } from '../_property/PropertyView';
import admin from './Admin.module.css';
import { TICK } from './ControlTable';
import { Fact } from './InfoCard';
import { type Decision, DecideDialog, OwnerDialog } from './ListingDialogs';
import look from './Listings.module.css';
import { ADMIN_TONE, type AdminListingFull, stateText } from './listing-types';
import { RoleAndCity } from './MemberRows';
import members from './Members.module.css';
import { STOP } from './MembersTop';
import { useRefresh } from './useRefresh';

const SWAP = 'M7 10h14l-4-4M17 14H3l4 4';

/** Super Admin: one property of a member in full, with its owner, and the decision right beside it (P1 Listing). */
export function ListingScreen({ id }: { id: string }) {
  const { messages } = usePreferences();
  const t = messages.listings;
  const router = useRouter();
  const [listing, setListing] = useState<AdminListingFull | null>(null);
  const [failed, setFailed] = useState<'gone' | 'load' | null>(null);
  const [open, setOpen] = useState<Decision | 'owner' | null>(null);
  const load = useCallback(async () => {
    const res = await api<AdminListingFull>(`/admin/listings/${id}`);
    setFailed(res.ok ? null : res.status === 404 || res.status === 400 ? 'gone' : 'load');
    if (res.ok) setListing(res.data);
  }, [id]);
  useRefresh(load);
  const back = (
    <Link href="/app/listings" className={admin.back}>
      <Icon path={ICON.chevronLeft} size={18} />
      {t.back}
    </Link>
  );
  if (failed === 'gone') {
    return (
      <>
        {back}
        <EmptyState title={t.gone} sub={t.noneSub} />
      </>
    );
  }
  if (!listing) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={4} label={messages.common.loading} />;
  const { owner, status } = listing;
  const waits = status === 'WAITING';
  const live = status === 'LIVE' || status === 'HIDDEN' || status === 'EXPIRED';
  const dates: [string, string | null][] = [
    [t.sentOn, listing.sentAt],
    [t.liveSince, live || status === 'SOLD' ? listing.approvedAt : null],
    [t.liveTo, live ? listing.liveUntil : null],
    [t.confirmedOn, live ? listing.confirmedAt : null],
    [listing.purpose === 'RENT' ? t.rentedOn : t.soldOn, listing.soldAt],
  ];
  return (
    <>
      {back}
      <PropertyView
        listing={listing}
        state={<Badge tone={ADMIN_TONE[status]}>{stateText(listing, messages)}</Badge>}
        side={
          <section className={`${styles.card} ${styles.part} ${styles.nowCard}`}>
            <h3 className={styles.partTitle}>{t.owner}</h3>
            <Link href={`/app/members/${owner.id}`} prefetch={false} className={look.owner} aria-label={`${t.openMember}: ${owner.fullName}`}>
              <span className={`${members.avatar} ${members.square}`} aria-hidden="true">
                {initials(owner.fullName)}
              </span>
              <span className={members.whoText}>
                <span className={members.lineName}>{owner.fullName}</span>
                <RoleAndCity role={owner.role} city={owner.city} />
              </span>
              <span className={members.go}>
                <Icon path={ICON.chevronRight} size={18} strokeWidth={2.4} />
              </span>
            </Link>
            <dl className={members.facts}>
              <Fact label={messages.admin.email}>
                <span className={look.long}>{owner.email}</span>
              </Fact>
              {owner.phone ? <Fact label={messages.admin.phone}>{owner.phone}</Fact> : null}
              {dates.map(([label, at]) =>
                at ? (
                  <Fact key={label} label={label}>
                    {dateText(at)}, {timeText(at)}
                  </Fact>
                ) : null,
              )}
            </dl>
            {listing.rejectReason ? (
              <p className={styles.why}>
                <b>{t.reason}</b>
                {listing.rejectReason}
              </p>
            ) : null}
            <div className={styles.acts}>
              {waits ? (
                <>
                  <Act icon={TICK} text={messages.admin.approve} first onClick={() => setOpen('approve')} />
                  <Act icon={STOP} text={messages.admin.reject} onClick={() => setOpen('reject')} />
                </>
              ) : null}
              {live ? <Act icon={STOP} text={t.down} red onClick={() => setOpen('reject')} /> : null}
              <Act icon={SWAP} text={t.newOwner} onClick={() => setOpen('owner')} />
            </div>
          </section>
        }
      />
      {open === 'approve' || open === 'reject' ? (
        <DecideDialog
          what={open}
          listings={[listing]}
          onClose={() => setOpen(null)}
          onDone={() => {
            // From the queue: on to the next one that waits.
            if (waits) void endUnfinished().then(() => router.push('/app/listings?show=WAITING'));
            else {
              setOpen(null);
              void load();
            }
          }}
        />
      ) : null}
      {open === 'owner' ? (
        <OwnerDialog
          listing={listing}
          onClose={() => setOpen(null)}
          onDone={() => {
            setOpen(null);
            void load();
          }}
        />
      ) : null}
    </>
  );
}
