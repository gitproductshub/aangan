'use client';

import { LISTING_DETAILS, LISTING_MORE, type ListingField, listingMissing, type ListingStep, listingSteps } from '@aangan/validation';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button } from '../../../components/Button';
import { LoadFailed } from '../../../components/LoadFailed';
import { OneLine } from '../../../components/OneLine';
import { useMessages } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { useToast } from '../../../components/Toast';
import { api } from '../../../lib/api';
import { endUnfinished } from '../../../lib/unfinished';
import guide from '../_customer/Guide.module.css';
import { StepBack } from '../_customer/GuideBack';
import { MediaStep } from './MediaStep';
import { failText } from './property-errors';
import styles from './Property.module.css';
import type { Entry } from './property-types';
import { Preview } from './Preview';
import { LeaveBack } from './StepBack';
import { answersOk, DetailsStep, MoreStep, PlaceStep, PriceStep, WordsStep } from './steps';
import { TypeCards } from './TypeCards';
import { useDraft } from './useDraft';
import { useFiles } from './useFiles';
import { WizardFrame } from './WizardFrame';

/** The steps after the first tap (Common p3 "step by step, draft saved by itself"). It opens where the member stopped. */
export function EditProperty({ id }: { id: string }) {
  const messages = useMessages();
  const t = messages.property;
  const router = useRouter();
  const toast = useToast();
  const { listing, failed, load, saved, change, flush, setFiles } = useDraft(id);
  const files = useFiles(id, listing?.files ?? [], setFiles);
  const [types, setTypes] = useState<Entry[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const page = `/app/listings/${id}`;
  // Not there (any more), or already sent: its own page says so.
  const elsewhere = failed === 'gone' ? '/app/listings' : listing && listing.status !== 'DRAFT' && !busy ? page : null;
  useEffect(() => {
    if (elsewhere) router.replace(elsewhere);
  }, [elsewhere, router]);
  useEffect(() => {
    void api<Entry[]>('/lists/PROPERTY').then((res) => res.ok && setTypes(res.data));
  }, []);
  if (failed === 'load') return <LoadFailed onRetry={() => void load()} />;
  if (!listing || elsewhere) return <SkeletonList rows={4} label={messages.common.loading} />;

  const form = listing.form ?? 'OTHER';
  const steps = listingSteps(form);
  const step = steps.includes(listing.step) ? listing.step : 'more';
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
  const inStep: Record<ListingStep, readonly ListingField[]> = { type: ['typeId'], place: ['cityId', 'areaId', 'areaText', 'address', 'pin'], price: ['size', 'unit', 'price'], details: LISTING_DETAILS[form], more: LISTING_MORE[form], media: [], words: ['description'] };
  const missing = listingMissing({ ...listing, areaText: listing.areaText?.trim() || null }, step === 'words' ? undefined : step);
  const right = answersOk(listing, step === 'words' ? steps.flatMap((s) => inStep[s]) : inStep[step]);
  const ready = missing.length === 0 && right;

  const close = async () => {
    setBusy(true);
    const [ok, all] = await Promise.all([flush(), files.settled()]);
    setBusy(false);
    // Shown there, with "Try again".
    if (!all) return go('media');
    if (!ok) return setError(messages.customer.saveFail);
    toast(t.draftKept);
    await endUnfinished();
    router.push('/app/listings');
  };
  const send = async () => {
    setBusy(true);
    setError(null);
    const res = (await flush()) ? await api(`/my-listings/${id}/send`, { method: 'POST', body: {} }) : null;
    if (res?.ok) {
      toast(t.sentToast);
      await endUnfinished();
      return router.replace(page);
    }
    setBusy(false);
    setError(failText(res?.error.code, messages));
  };
  const pickType = (type: Entry) => {
    change({ type, form: type.form, step: 'place' }, { typeId: type.id, step: 'place' });
    void flush();
  };

  return (
    <WizardFrame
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
      aside={<Preview listing={listing} />}
      buttons={
        <>
          {at > 0 ? (
            <Button variant="secondary" className={guide.back} disabled={busy} onClick={() => go(steps[at - 1])}>
              {messages.customer.back}
            </Button>
          ) : null}
          {step === 'words' ? (
            <Button className={guide.next} disabled={!ready || busy || files.busy} aria-busy={busy} onClick={() => void send()}>
              {t.send}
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
      {step === 'type' ? <TypeCards types={types} value={listing.typeId} onPick={pickType} /> : null}
      {step === 'place' ? <PlaceStep listing={listing} set={set} /> : null}
      {step === 'price' ? <PriceStep listing={listing} set={set} /> : null}
      {step === 'details' ? <DetailsStep listing={listing} set={set} /> : null}
      {step === 'more' ? <MoreStep listing={listing} set={set} /> : null}
      {step === 'media' ? <MediaStep list={listing.files} files={files} /> : null}
      {step === 'words' ? <WordsStep listing={listing} set={set} onGo={go} /> : null}
      {step === 'words' && !ready ? <p className={styles.hint}>{t.notComplete}</p> : null}
      {step === 'words' ? <p className={styles.hint}>{t.sendHint}</p> : null}
      {files.busy && (busy || step === 'words') ? (
        <p className={styles.hint} role="status">
          {t.files.wait}
        </p>
      ) : null}
      {error ? <OneLine className={guide.failed}>{error}</OneLine> : null}
    </WizardFrame>
  );
}
