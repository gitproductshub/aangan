'use client';

import { isDealFee, isPaidDay, isRupees } from '@aangan/validation';
import { useState } from 'react';
import { Button } from '../../../components/Button';
import { usePreferences } from '../../../components/PreferencesProvider';
import { api } from '../../../lib/api';
import { addDays, dayDate, todayDay } from '../../../lib/date';
import { priceText, rupees } from '../../../lib/money';
import { OneDay, type View } from '../_admin/Calendar';
import { DialogFrame } from '../_admin/DialogFrame';
import { NumberField, Pick } from '../_property/fields';
import property from '../_property/Property.module.css';
import { type DealFull, dealWrong, type FeeDraft } from './deal-types';
import styles from './Deals.module.css';
import { FeeFields, firstFee } from './FeeFields';

interface Dialog {
  deal: DealFull;
  onClose: () => void;
  onDone: () => void;
}
function useSend(path: string, onDone: () => void) {
  const t = usePreferences().messages.deal;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const send = async (body: object) => {
    setBusy(true);
    setError(null);
    const res = await api(path, { method: 'POST', body });
    if (res.ok) return onDone();
    setBusy(false);
    setError(dealWrong(res.error.code, t.wrong));
  };
  return { busy, error, send };
}

/** "Deal is done": the last price and the commission, already filled in when they are known. */
export function DoneDialog({ deal: d, onClose, onDone }: Dialog) {
  const { messages } = usePreferences();
  const t = messages.deal;
  const [amount, setAmount] = useState(d.amount);
  const [fee, setFee] = useState<FeeDraft>(d.feeKind ? { feeKind: d.feeKind, fee: d.fee } : firstFee(d.kind));
  const { busy, error, send } = useSend(`/broker/deals/${d.id}/stage`, onDone);
  const rent = d.kind === 'RENT';
  const amountGood = isRupees(amount);
  return (
    <DialogFrame title={t.done} busy={busy} error={error} onClose={onClose}>
      <p className={property.askText}>{t.doneSub}</p>
      <div className={styles.dialogBody}>
        <NumberField label={rent ? t.rentPrice : t.priceSale} prefix="₹" digits={10} value={amount} onChange={setAmount} help={amount ? (rent ? rupees(amount) : priceText(amount, messages.money)) : undefined} error={amountGood ? undefined : t.priceWrong} />
        <FeeFields kind={d.kind} amount={amount} value={fee} onChange={setFee} />
      </div>
      <Button fullWidth disabled={busy || !amountGood || !isDealFee(fee.feeKind, fee.fee, d.kind)} aria-busy={busy} onClick={() => void send({ stage: 'DONE', amount, ...fee })}>
        {t.done}
      </Button>
    </DialogFrame>
  );
}

/** "Commission came": how much and on which day. What is still to come stands there already. */
export function CameDialog({ deal: d, onClose, onDone }: Dialog) {
  const { messages } = usePreferences();
  const t = messages.deal;
  const today = todayDay();
  const rest = (d.feeTotal ?? 0) - d.received;
  const [amount, setAmount] = useState<number | null>(rest > 0 ? rest : null);
  const [day, setDay] = useState(today);
  const [other, setOther] = useState(false);
  const [view, setView] = useState<View>('days');
  const { busy, error, send } = useSend(`/broker/deals/${d.id}/payments`, onDone);
  const good = isRupees(amount);
  const choice = other ? 'other' : day === today ? 'today' : 'yesterday';
  return (
    <DialogFrame title={t.addCame} busy={busy} error={error} onClose={onClose}>
      <div className={styles.dialogBody}>
        <NumberField label={t.cameHowMuch} prefix="₹" digits={9} value={amount} onChange={setAmount} help={amount ? rupees(amount) : undefined} error={good ? undefined : messages.book.maxWrong} />
        <Pick
          label={t.cameWhen}
          options={[
            { value: 'today', label: t.todayDay },
            { value: 'yesterday', label: t.yesterday },
            { value: 'other', label: other ? dayDate(day) : t.otherDay },
          ]}
          value={choice}
          onChange={(next) => {
            const now = next ?? choice;
            setOther(now === 'other');
            if (now !== 'other') setDay(now === 'today' ? today : addDays(today, -1));
          }}
        />
        {other ? (
          <div className={styles.calendar}>
            <OneDay day={day} last={today} view={view} onView={setView} onPick={setDay} />
          </div>
        ) : null}
      </div>
      <Button fullWidth disabled={busy || !good || !isPaidDay(day)} aria-busy={busy} onClick={() => void send({ amount, day })}>
        {messages.listings.limitSave}
      </Button>
    </DialogFrame>
  );
}
