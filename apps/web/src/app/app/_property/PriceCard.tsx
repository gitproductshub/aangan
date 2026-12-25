'use client';

import { isRupees } from '@aangan/validation';
import { type FormEvent, useState } from 'react';
import { Button } from '../../../components/Button';
import { useMessages } from '../../../components/PreferencesProvider';
import { priceText } from '../../../lib/money';
import { DialogFrame } from '../_admin/DialogFrame';
import dialog from '../Settings.module.css';
import { NumberField } from './fields';
import styles from './Property.module.css';

/** A new price for a property that is Live. `send` gives the error line, or null when it is saved. */
export function PriceCard({ price, send, onClose }: { price: number | null; send: (price: number) => Promise<string | null>; onClose: () => void }) {
  const messages = useMessages();
  const t = messages.property;
  const [value, setValue] = useState(price);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const good = value !== null && isRupees(value);
  const ready = good && value !== price && !busy;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    setBusy(true);
    const wrong = await send(value);
    if (wrong === null) return;
    setBusy(false);
    setError(wrong);
  };
  return (
    <DialogFrame title={t.priceAsk.title} busy={busy} error={error} onClose={onClose}>
      <p className={styles.askText}>{t.priceAsk.sub}</p>
      <form noValidate className={styles.priceForm} onSubmit={(e) => void submit(e)}>
        <NumberField label={t.price} prefix="₹" digits={11} value={value} onChange={setValue} help={good ? priceText(value, messages.money) : t.priceHelp} error={good ? undefined : t.needPrice} />
        <div className={dialog.actions}>
          <button type="button" className={dialog.cancel} disabled={busy} onClick={onClose}>
            {messages.common.cancel}
          </button>
          <Button type="submit" className={dialog.grow} disabled={!ready} aria-busy={busy}>
            {messages.staff.save}
          </Button>
        </div>
      </form>
    </DialogFrame>
  );
}
