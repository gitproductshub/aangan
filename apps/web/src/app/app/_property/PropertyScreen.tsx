'use client';

import { refusalIn } from '@aangan/validation';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Badge } from '../../../components/Chip';
import { Icon, ICON } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { OptionGroup } from '../../../components/OptionGroup';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { dateText } from '../../../lib/date';
import { MEGAPHONE, TALK } from '../../../lib/page-icons';
import { endUnfinished } from '../../../lib/unfinished';
import { TICK } from '../_admin/ControlTable';
import { useRefresh } from '../_admin/useRefresh';
import { useMember } from '../member-context';
import { ClaimsCard } from '../_customers/ClaimsCard';
import { ShareLink } from '../_find/ShareLink';
import { SendToOwner } from '../_agreement/SendToOwner';
import { WithBroker, WithBrokers } from '../_agreement/WithBroker';
import { DoorsCard } from '../_network/DoorsCard';
import { PlaceCard, useOwnAct } from '../_own/PlaceCard';
import { AskCard } from './AskCard';
import { BIN, PEN } from './DeleteDraft';
import { OwnerCard } from './OwnerStep';
import { PriceCard } from './PriceCard';
import { failText } from './property-errors';
import styles from './Property.module.css';
import { isFull, type ListingFull, type ListingStatus, type Sent, STATUS_TONE, wordsFor } from './property-types';
import { Act, PropertyView } from './PropertyView';
import { helpingText, SEND, useSend } from './Drafts';
import { REDO, StillThereCard, useMySummary, useOwnerAct } from './StillThere';
import { useRemoved } from './useUndo';

const TWO = 'M8 10a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2zM16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2';
const RUPEE = 'M18 5H7h3a4 4 0 0 1 0 8H7l6 6M7 9h11';

type Asking = 'edit' | 'back' | 'again' | 'copy' | 'remove' | 'sold' | 'price' | 'owner';
/** The date that stands in the line under the title of a state. */
const dateOf = (l: ListingFull): string | null => ({ DRAFT: null, WAITING: l.sentAt, LIVE: l.liveUntil, HIDDEN: null, EXPIRED: l.liveUntil, HELD: null, REJECTED: null, SOLD: l.soldAt })[l.status];
/** Buyers see it, or would again after one tap. */
const UP: ListingStatus[] = ['LIVE', 'HIDDEN'];

/** One property of the member: how it stands, everything about it, and what can be done with it. */
export function PropertyScreen({ id }: { id: string }) {
  const { messages, locale } = usePreferences();
  const router = useRouter();
  const toast = useToast();
  const removed = useRemoved();
  const { role, house } = useMember();
  const customer = role === 'CUSTOMER';
  /** He sells his land himself (Phase 7.8), or gives it to one broker like an owner (Phase 7.10). */
  const developer = role === 'DEVELOPER';
  const may = customer || role === 'BROKER' || developer;
  const [listing, setListing] = useState<ListingFull | null>(null);
  const [failed, setFailed] = useState<'gone' | 'load' | null>(null);
  const [asking, setAsking] = useState<Asking | null>(null);
  const load = useCallback(async () => {
    if (!may) return;
    const res = await api<ListingFull>(`/my-listings/${id}`);
    setFailed(res.ok ? null : res.status === 404 || res.status === 400 ? 'gone' : 'load');
    if (res.ok) setListing(res.data);
  }, [may, id]);
  useRefresh(load);
  const { act: quick, busy } = useOwnerAct(load);
  const { summary, reload } = useMySummary(may);
  const own = useOwnAct();
  const { send, sending } = useSend(async () => {
    await Promise.all([load(), reload()]);
    // Wanted only in the Broker Network: now its terms.
    if (listing?.offWebsite) router.push(`/app/network/put/${id}`);
  });
  const away = !may || failed === 'gone';
  useEffect(() => {
    if (away && !asking) router.replace('/app/listings');
  }, [away, asking, router]);
  if (failed === 'load' && !listing) return <LoadFailed onRetry={() => void load()} />;
  if (!listing || away) return <SkeletonList rows={4} label={messages.common.loading} />;

  const { status, helping } = listing;
  const t = wordsFor(messages.property, listing);
  const edit = `/app/listings/${id}/edit`;
  const act = async <T,>(what: string, then: (data: T) => string, done?: string): Promise<string | null> => {
    const res = await api<T>(`/my-listings/${id}/${what}`, { method: 'POST', body: {} });
    if (!res.ok) return failText(res.error.code, messages);
    if (done) toast(done);
    await endUnfinished();
    router.push(then(res.data));
    return null;
  };
  /** Stays on this page and shows the new state. */
  const stay = async (what: string, done: string, body: object = {}): Promise<string | null> => {
    const res = await api(`/my-listings/${id}/${what}`, { method: 'POST', body });
    if (!res.ok) return failText(res.error.code, messages);
    toast(done);
    setAsking(null);
    void load();
    return null;
  };
  const date = dateOf(listing);
  const up = UP.includes(status);
  const editWord = status === 'REJECTED' ? t.fix : status === 'SOLD' ? t.again : t.edit;
  // Complete but not sent: no free place was open, or one is open again (owner, 25/12/2026).
  const unsent = status === 'DRAFT' && listing.complete;
  // Written for somebody else it takes no place of the member.
  const full = isFull(summary) && !helping;
  const now = house && status === 'DRAFT' ? { title: messages.own.tabs.saved, sub: listing.complete ? messages.own.placeSub : messages.own.halfSub } : helping ? helpingText(helping, listing.complete, messages) : unsent ? { title: full ? t.limit.title : t.limit.ready, sub: full ? null : t.limit.readySub } : t.now[status];
  const rented = status === 'SOLD' && listing.purpose === 'RENT' && listing.complete;
  /** Free again: Live at once with the rent of now, or a draft that waits for a place. */
  const again = async (money: { price: number; deposit?: number }): Promise<string | null> => {
    const res = await api<{ status: Sent | 'DRAFT' }>(`/my-listings/${id}/again`, { method: 'POST', body: money });
    if (!res.ok) return failText(res.error.code, messages);
    if (res.data.status !== 'DRAFT') toast(res.data.status === 'LIVE' ? t.againDone : t.sentToast);
    setAsking(null);
    void load();
    void reload();
    return null;
  };
  const editButton = <Act icon={status === 'SOLD' ? REDO : PEN} text={editWord} first={status === 'REJECTED' || status === 'SOLD'} onClick={() => setAsking(rented ? 'again' : 'edit')} />;
  return (
    <>
      <PropertyView
        listing={listing}
        state={house && status === 'DRAFT' ? <Badge tone={unsent ? 'info' : 'warn'}>{messages.own[unsent ? 'ready' : 'half']}</Badge> : helping ? <Badge tone="info">{fill(messages.agreement.draft.forWho, { n: helping.name })}</Badge> : <Badge tone={unsent ? 'warn' : STATUS_TONE[status]}>{unsent ? t.limit.chip : t.status[status]}</Badge>}
        side={
          <>
            {house && unsent ? <PlaceCard id={id} onChange={load} /> : null}
            {helping ? null : customer || developer ? <WithBroker listing={listing} /> : <><DoorsCard listing={listing} onChange={load} /><WithBrokers listing={listing} />{status === 'DRAFT' || house ? null : <ClaimsCard listingId={id} open={status === 'LIVE'} />}</>}
            {house ? null : <OwnerCard listing={listing} />}
            {listing.ask || listing.renew ? (
              <StillThereCard listing={listing} busy={busy} onAct={quick} />
            ) : null}
            <section className={`${styles.card} ${styles.part}`}>
              <h3 className={styles.partTitle}>{now.title}</h3>
              {now.sub ? <p className={styles.nowText}>{date ? fill(now.sub, { d: dateText(date) }) : now.sub}</p> : <p className={styles.why}>{t.limit.reason}</p>}
              {(listing.heldReason ?? listing.rejectReason) ? (
                <p className={styles.why}>
                  <b>{t.why}</b>
                  {refusalIn(listing.heldReason ?? listing.rejectReason ?? '', locale)}
                </p>
              ) : null}
              {listing.byAangan ? <p className={styles.nowText}>{t.byAangan}</p> : null}
              {listing.correctedAt ? <p className={styles.nowText}>{fill(t.correctedOn, { d: dateText(listing.correctedAt) })}</p> : null}
              {up ? (
                <div className={styles.dealRow}>
                  <OptionGroup
                    label={t.deal.label}
                    value={listing.negotiating ? 'talks' : 'open'}
                    options={[
                      { value: 'open', label: t.deal.open },
                      { value: 'talks', label: t.deal.talks },
                    ]}
                    onChange={(v) => void quick(id, 'deal', messages.settings.saved, { on: v === 'talks' })}
                  />
                </div>
              ) : null}
              <div className={styles.acts}>
                {unsent && !house && !full && helping?.state !== 'SENT' && helping?.state !== 'CLOSED' ? <Act icon={SEND} text={helping ? fill(messages.agreement.draft.send, { n: helping.name }) : t.send} first disabled={sending || !summary} onClick={() => (helping ? setAsking('owner') : void send(listing))} /> : null}
                {helping?.agreementId ? (
                  <Link href={`/app/agreements/${helping.agreementId}`} className={`${styles.act} ${styles.first}`}>
                    {messages.agreement.give.open}
                    <Icon path={ICON.chevronRight} size={18} strokeWidth={2.2} />
                  </Link>
                ) : null}
                {status === 'DRAFT' && (!helping || helping.state === 'WRITING') ? (
                  <Link href={edit} className={unsent && (house || !full) ? styles.act : `${styles.act} ${styles.first}`}>
                    {unsent ? t.edit : t.goOn}
                    <Icon path={ICON.chevronRight} size={18} strokeWidth={2.2} />
                  </Link>
                ) : null}
                {status === 'REJECTED' || status === 'SOLD' ? editButton : null}
                {up || status === 'EXPIRED' || status === 'HELD' ? <Act icon={TICK} text={t.markSold} first={!listing.ask && !listing.renew} onClick={() => setAsking('sold')} /> : null}
                {up ? <Act icon={RUPEE} text={t.newPrice} onClick={() => setAsking('price')} /> : null}
                {status === 'DRAFT' || status === 'REJECTED' || status === 'SOLD' ? null : editButton}
                {house && (up || status === 'EXPIRED') ? <Act icon={REDO} text={messages.own.acts.unpublish} onClick={() => setAsking('back')} /> : null}
                {status === 'DRAFT' || status === 'WAITING' ? null : (
                  <Link href={`/app/enquiries?${developer ? 'of=land&' : ''}property=${id}`} className={styles.act} aria-label={messages.enquiry.ofThis}>
                    <Icon path={TALK} size={18} strokeWidth={1.9} />
                    {messages.panel.title.enquiries}
                  </Link>
                )}
                {status === 'LIVE' && !listing.offWebsite ? <ShareLink listing={listing} /> : null}
                {status === 'LIVE' && !house && !helping ? (
                  <Link href="/app/promote" className={styles.act}>
                    <Icon path={MEGAPHONE} size={18} strokeWidth={1.9} />
                    {messages.promote.title}
                  </Link>
                ) : null}
                {helping ? null : <Act icon={TWO} text={t.copy} onClick={() => setAsking('copy')} />}
                {helping?.state === 'SENT' ? null : <Act icon={BIN} text={t.remove} red onClick={() => setAsking('remove')} />}
              </div>
            </section>
          </>
        }
      />
      {asking === 'owner' && helping ? <SendToOwner id={id} owner={helping.name} onDone={async () => (setAsking(null), await load())} onClose={() => setAsking(null)} /> : null}
      {asking === 'edit' ? <AskCard title={t.editAsk.title} sub={house ? messages.own.editAsk : up ? `${t.editAsk.sub} ${t.editAsk.live}` : t.editAsk.sub} button={editWord} yes={() => act('reopen', () => edit)} onClose={() => setAsking(null)} /> : null}
      {asking === 'back' ? <AskCard title={messages.own.unpublishAsk[0] ?? ''} sub={messages.own.unpublishAsk[1] ?? ''} button={messages.own.acts.unpublish} yes={() => own('unpublish', [id], () => (setAsking(null), void load()))} onClose={() => setAsking(null)} /> : null}
      {asking === 'copy' ? <AskCard {...t.copyAsk} button={t.copy} yes={() => act<{ id: string }>('copy', (d) => `/app/listings/${d.id}/edit`, t.copied)} onClose={() => setAsking(null)} /> : null}
      {asking === 'remove' ? <AskCard danger {...(status === 'DRAFT' ? t.draftAsk : t.removeAsk)} button={t.remove} yes={() => act<{ undo: boolean }>('remove', (d) => (removed(id, d.undo), '/app/listings'))} onClose={() => setAsking(null)} /> : null}
      {asking === 'sold' ? <AskCard {...t.soldAsk} button={t.markSold} yes={() => stay('sold', t.soldDone)} onClose={() => setAsking(null)} /> : null}
      {asking === 'again' ? <PriceCard listing={listing} again={{ other: () => setAsking('edit') }} send={again} onClose={() => setAsking(null)} /> : null}
      {asking === 'price' ? <PriceCard listing={listing} send={(next) => stay('price', t.priceDone, next)} onClose={() => setAsking(null)} /> : null}
    </>
  );
}
