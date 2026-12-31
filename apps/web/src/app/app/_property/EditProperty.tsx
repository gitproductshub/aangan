'use client';

import { firstUnit, type ListingPurpose, type ListingStep, listingSteps, purposeFits } from '@aangan/validation';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button } from '../../../components/Button';
import { LoadFailed } from '../../../components/LoadFailed';
import { OneLine } from '../../../components/OneLine';
import { useMessages } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { endUnfinished } from '../../../lib/unfinished';
import guide from '../_customer/Guide.module.css';
import { StepBack } from '../_customer/GuideBack';
import { SendToOwner } from '../_agreement/SendToOwner';
import { ReasonDialog } from '../_admin/ReasonDialog';
import { useMember } from '../member-context';
import { ForWho, useSeesMembers } from './ForWho';
import { MediaStep } from './MediaStep';
import { OwnerStep } from './OwnerStep';
import { failText } from './property-errors';
import styles from './Property.module.css';
import { type Entry, type HelpedListing, isFull, type ListingFull, type Sent, wordsFor } from './property-types';
import { Preview } from './Preview';
import { LeaveBack } from './StepBack';
import { DetailsStep, PlaceStep, PriceStep, whatIsLeft, WordsStep } from './steps';
import { useMySummary } from './StillThere';
import { PlacesFull } from './Drafts';
import { TypeCards } from './TypeCards';
import { useDraft } from './useDraft';
import { LISTING_FILES, useFiles } from './useFiles';
import { WizardFrame } from './WizardFrame';

/** The price of a sale is not the rent of a month: it is asked again (the server does the same). */
const turnTo = (purpose: ListingPurpose) => ({ purpose, price: null, deposit: null });

/** The steps after the first tap (Common p3 "step by step, draft saved by itself"). It opens where the member stopped. Staff write one for a member with the same steps (Phase 9.7). */
export function EditProperty({ id }: { id: string }) {
  const { role } = useMember();
  return role === 'STAFF' || role === 'SUPER_ADMIN' ? <Steps id={id} base={`/help-listings/${id}`} helps /> : <Steps id={id} base={`/my-listings/${id}`} />;
}

function Steps({ id, base, helps = false }: { id: string; /** Its address in the API. */ base: string; helps?: boolean }) {
  /** Aangan's own stays in "Saved"; where it goes is chosen on its page (Phase 10.9). */
  const house = useMember().house === true;
  const messages = useMessages();
  const router = useRouter();
  const toast = useToast();
  const { listing, failed, load, saved, change, flush, setFiles } = useDraft<ListingFull & Partial<HelpedListing>>(base);
  const { summary: mine } = useMySummary(!helps);
  const owner = listing?.owner;
  const summary = listing?.owner ? { used: listing.used ?? 0, most: listing.most ?? null, videoMinutes: listing.videoMinutes ?? 0, photos: listing.photos } : mine;
  const files = useFiles(base, LISTING_FILES, listing?.files ?? [], setFiles, summary?.videoMinutes ?? null, summary?.photos);
  const [types, setTypes] = useState<Entry[] | null>(null);
  /** Turned to rent while the kind that is chosen is only sold: nothing is changed until another kind is tapped. */
  const [turned, setTurned] = useState<ListingPurpose | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Written for somebody else: he gets it, not Aangan (Phase 3.9). */
  const [giving, setGiving] = useState(false);
  const page = `/app/listings/${id}`;
  /** After it is thrown away or with its broker: the page of the member, for those who may open it. */
  const seesMembers = useSeesMembers();
  const after = owner && seesMembers ? `/app/members/${owner.id}` : '/app/listings';
  // Not there (any more), or already sent: its own page says so.
  const elsewhere = failed === 'gone' ? '/app/listings' : listing && (listing.status !== 'DRAFT' || (listing.helping && listing.helping.state !== 'WRITING')) && !busy ? page : null;
  useEffect(() => {
    if (elsewhere) router.replace(elsewhere);
  }, [elsewhere, router]);
  useEffect(() => {
    void api<Entry[]>('/lists/PROPERTY').then((res) => res.ok && setTypes(res.data));
  }, []);
  if (failed === 'load') return <LoadFailed onRetry={() => void load()} />;
  if (!listing || elsewhere) return <SkeletonList rows={4} label={messages.common.loading} />;

  const t = wordsFor(messages.property, listing);
  const steps = listingSteps(listing);
  // A step that this kind does not have (any more): the next one.
  const step = steps.includes(listing.step) ? listing.step : 'media';
  const at = steps.indexOf(step);
  const go = (to: ListingStep | undefined) => {
    if (!to) return;
    setError(null);
    change({ step: to }, { step: to });
    void flush();
  };
  const set: Parameters<typeof PlaceStep>[0]['set'] = (answers, shown = {}) => {
    setError(null);
    change(shown, answers);
  };
  const purpose = turned ?? listing.purpose;
  const full = isFull(summary) && !listing.helping;
  const left = step === 'type' && turned ? t.pickKind : whatIsLeft(listing, step === 'words' ? undefined : step, t);
  const ready = left === null;

  const close = async () => {
    setBusy(true);
    const [ok, all] = await Promise.all([flush(), files.settled()]);
    setBusy(false);
    // Shown there, with "Try again".
    if (!all) return go('media');
    if (!ok) return setError(messages.customer.saveFail);
    toast(t.draftKept);
    await endUnfinished();
    router.push(helps ? after : '/app/listings');
  };
  const send = async () => {
    setBusy(true);
    setError(null);
    if (house) {
      const kept = await flush();
      if (!kept) {
        setError(messages.customer.saveFail);
        return setBusy(false);
      }
      toast(messages.own.saved);
      await endUnfinished();
      return router.replace(page);
    }
    if (listing.helping || helps) {
      if (await flush()) setGiving(true);
      else setError(messages.customer.saveFail);
      return setBusy(false);
    }
    const res = (await flush()) ? await api<{ status: Sent }>(`/my-listings/${id}/send`, { method: 'POST', body: {} }) : null;
    if (res?.ok) {
      toast(res.data.status === 'LIVE' ? t.againDone : t.sentToast);
      await endUnfinished();
      // A broker wanted it only in the Broker Network: now its terms (it goes on to its own page when it stands there already).
      return router.replace(listing.offWebsite ? `/app/network/put/${id}` : page);
    }
    // Complete, but no free place: its own page says so (owner, 25/12/2026).
    if (res?.error.code === 'LISTING_PLACES_FULL') {
      await endUnfinished();
      return router.replace(page);
    }
    setBusy(false);
    setError(failText(res?.error.code, messages));
  };
  const give = owner?.role === 'BROKER';
  const pickType = (type: Entry) => {
    const form = type.form ?? 'OTHER';
    // "3 vigha" of a flat, or 900 sq ft of a farm: said again.
    const unit = firstUnit(form);
    const measured = unit && unit !== firstUnit(listing.form ?? 'OTHER') && unit !== listing.unit ? { unit, size: null } : {};
    const step = steps[1] ?? 'place';
    change({ type, form: type.form, step }, { typeId: type.id, step, ...measured, ...(turned ? turnTo(turned) : {}) });
    setTurned(null);
    void flush();
  };
  const turn = (to: ListingPurpose) => {
    setError(null);
    if (to === listing.purpose) return setTurned(null);
    if (!purposeFits(to, listing.form ?? 'OTHER')) return setTurned(to);
    change({}, turnTo(to));
    void flush();
  };

  return (
    <WizardFrame
      kind={{ form: listing.form, purpose: step === 'type' ? purpose : listing.purpose }}
      step={step}
      steps={steps}
      close={t.saveClose}
      busy={busy}
      onClose={() => void close()}
      state={
        <span className={styles.saved} data-state={saved} role="status">
          {saved === 'saved' ? t.saved : saved === 'saving' ? t.saving : t.notSaved}
        </span>
      }
      who={owner ? <ForWho id={id} name={owner.fullName} onGone={() => void endUnfinished().then(() => router.replace(after))} /> : null}
      aside={<Preview listing={listing} />}
      left={left}
      notes={
        <>
          {full && step === 'type' ? <PlacesFull most={summary?.most ?? 0} text={helps ? messages.listingHelp.full : undefined} /> : null}
          {step === 'words' && ready && !helps ? <p className={styles.hint}>{listing.helping ? fill(messages.agreement.offer.sub, { n: listing.helping.name }) : house ? messages.own.saveHint : listing.again ? t.againHint : t.sendHint}</p> : null}
          {files.busy && (busy || step === 'words') ? (
            <p className={styles.hint} role="status">
              {t.files.wait}
            </p>
          ) : null}
        </>
      }
      error={error ? <OneLine className={styles.wrongLine}>{error}</OneLine> : null}
      buttons={
        <>
          {at > 0 ? (
            <Button variant="secondary" className={guide.back} disabled={busy} onClick={() => go(steps[at - 1])}>
              {messages.customer.back}
            </Button>
          ) : null}
          {step === 'words' ? (
            <Button className={guide.next} disabled={!ready || busy || files.busy} aria-busy={busy} onClick={() => void send()}>
              {listing.helping ? fill(messages.agreement.draft.send, { n: listing.helping.name }) : helps ? messages.listingHelp[give ? 'give' : 'send'] : house ? messages.own.save : t.send}
            </Button>
          ) : (
            <Button className={guide.next} disabled={!ready || busy} onClick={() => go(steps[at + 1])}>
              {messages.customer.next}
            </Button>
          )}
        </>
      }
    >
      {at > 0 ? <StepBack key={step} onBack={() => go(steps[at - 1])} /> : <LeaveBack notSaved={saved === 'failed'} />}
      {step === 'type' ? <TypeCards purpose={purpose} onPurpose={turn} types={types} value={listing.typeId} role={owner?.role} onPick={pickType} /> : null}
      {step === 'owner' ? <OwnerStep listing={listing} set={set} /> : null}
      {step === 'place' ? <PlaceStep listing={listing} set={set} /> : null}
      {step === 'price' ? <PriceStep listing={listing} set={set} /> : null}
      {step === 'details' ? <DetailsStep listing={listing} set={set} /> : null}
      {step === 'media' ? <MediaStep listing={listing} list={listing.files} files={files} minutes={summary?.videoMinutes ?? null} papers={!helps} /> : null}
      {/* Seen before the button is tapped: it will stay a draft. */}
      {step === 'words' && full ? <PlacesFull most={summary?.most ?? 0} text={helps ? messages.listingHelp.full : undefined} /> : null}
      {step === 'words' ? <WordsStep listing={listing} set={set} onGo={go} /> : null}
      {giving && owner ? (
        <ReasonDialog<{ status: Sent | 'DRAFT' }>
          title={messages.listingHelp[give ? 'giveTitle' : 'sendTitle']}
          sub={messages.listingHelp[give ? 'giveSub' : 'sendSub']}
          button={messages.listingHelp[give ? 'give' : 'send']}
          send={(reason) => api(`${base}/send`, { method: 'POST', body: { reason } })}
          onClose={() => setGiving(false)}
          onDone={async ({ status }) => {
            toast(status === 'DRAFT' ? messages.listingHelp.given : status === 'LIVE' ? t.againDone : t.sentToast);
            await endUnfinished();
            router.replace(status === 'DRAFT' ? after : page);
          }}
        />
      ) : null}
      {giving && listing.helping ? (
        <SendToOwner
          id={id}
          owner={listing.helping.name}
          onDone={async () => {
            await endUnfinished();
            router.replace(page);
          }}
          onClose={() => setGiving(false)}
        />
      ) : null}
    </WizardFrame>
  );
}
