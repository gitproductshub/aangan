'use client';

import { isRupees, listingAnswerOk } from '@aangan/validation';
import { type FormEvent, useState } from 'react';
import { Button } from '../../../components/Button';
import { useMessages } from '../../../components/PreferencesProvider';
import { DialogFrame } from '../_admin/DialogFrame';
import dialog from '../Settings.module.css';
import { NumberField } from './fields';
import styles from './Property.module.css';
import { type ListingFull, priceOf, wordsFor } from './property-types';

/**
 * A new price for a property that is Live, or the rent of now for a rented-out one that is free again (`again`; then the same rent is fine
 * too, and `other` opens the whole form). `send` gives the error line, or null when it is saved.
 */
export function PriceCard({ listing, again, send, onClose }: { listing: ListingFull; again?: { other: () => void }; send: (next: { price: number; deposit?: number }) => Promise<string | null>; onClose: () => void }) {
  const messages = useMessages();
  const t = wordsFor(messages.property, listing);
  const words = again ? t.againAsk : t.priceAsk;
  const rent = listing.purpose === 'RENT';
  const [value, setValue] = useState(listing.price);
  const [deposit, setDeposit] = useState(listing.deposit);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const good = value !== null && isRupees(value);
  const depositGood = !rent || (deposit !== null && listingAnswerOk('deposit', deposit));
  const ready = good && depositGood && (again !== undefined || value !== listing.price || deposit !== listing.deposit) && !busy;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    setBusy(true);
    const wrong = await send({ price: value, ...(rent && deposit !== null ? { deposit } : {}) });
    if (wrong === null) return;
    setBusy(false);
    setError(wrong);
  };
  return (
    <DialogFrame title={words.title} busy={busy} error={error} onClose={onClose}>
      <p className={styles.askText}>{words.sub}</p>
      <form noValidate className={styles.priceForm} onSubmit={(e) => void submit(e)}>
        <NumberField label={t.price} prefix="₹" digits={11} value={value} onChange={setValue} help={good ? priceOf({ price: value, purpose: listing.purpose }, messages) : t.priceHelp} error={good ? undefined : t.needPrice} />
        {rent ? <NumberField label={t.fields.deposit} prefix="₹" digits={10} value={deposit} onChange={setDeposit} help={t.depositHelp} error={depositGood ? undefined : t.needDeposit} /> : null}
        <div className={dialog.actions}>
          <button type="button" className={dialog.cancel} disabled={busy} onClick={onClose}>
            {messages.common.cancel}
          </button>
          <Button type="submit" className={dialog.grow} disabled={!ready} aria-busy={busy}>
            {again ? t.again : messages.staff.save}
          </Button>
        </div>
        {again ? (
          <button type="button" className={styles.otherWay} disabled={busy} onClick={again.other}>
            {t.againAsk.other}
          </button>
        ) : null}
      </form>
    </DialogFrame>
  );
}
