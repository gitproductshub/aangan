'use client';

import { isMoneyAmount, MONEY_FOR, MONEY_WAYS, moneyAnswerOk, type MoneyFor, type MoneyWay } from '@aangan/validation';
import { useState } from 'react';
import { Button } from '../../../components/Button';
import { usePreferences } from '../../../components/PreferencesProvider';
import { TextField } from '../../../components/TextField';
import { api } from '../../../lib/api';
import { dayDate, dayOf, todayDay, typeDay } from '../../../lib/date';
import { priceText } from '../../../lib/money';
import { DialogFrame } from '../_admin/DialogFrame';
import { NumberField, Pick } from '../_property/fields';
import property from '../_property/Property.module.css';
import { type MoneyLine, RUPEE, workFail } from './money-types';

interface Props {
  base: string;
  onClose: () => void;
  onDone: () => void;
}
function useSave({ base, onDone }: Props) {
  const { messages } = usePreferences();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async (path: string, body: object) => {
    setBusy(true);
    setError(null);
    const res = await api(`${base}${path}`, { method: 'POST', body });
    if (res.ok) return onDone();
    setBusy(false);
    setError(workFail(res.error.code, messages));
  };
  return { busy, error, save };
}

/** Rupees, with the same said shortly below: "₹1.2 crore". So one zero too many is seen. */
export function Rupees({ label, value, onChange }: { label: string; value: number | null; onChange: (value: number | null) => void }) {
  const { site, projectMoney: t } = usePreferences().messages;
  return <NumberField label={label} prefix="₹" digits={12} value={value} help={value && value >= 1000 ? priceText(value, site.money) : undefined} error={value !== null && !isMoneyAmount(value) ? t.amountWrong : undefined} onChange={onChange} />;
}

/** Money that was paid or came in. */
export function EntryDialog({ entry, ...props }: Props & { entry: MoneyLine | null }) {
  const t = usePreferences().messages.projectMoney;
  const { busy, error, save } = useSave(props);
  const [way, setWay] = useState<MoneyWay>(entry?.way ?? 'OUT');
  const [what, setWhat] = useState<MoneyFor | null>(entry?.what ?? null);
  const [amount, setAmount] = useState<number | null>(entry?.amount ?? null);
  const [day, setDay] = useState(dayDate(entry?.day ?? todayDay()));
  const [note, setNote] = useState(entry?.note ?? '');
  const body = { way, what, amount, day: dayOf(day), note: note.trim() || null };
  const dayWrong = !moneyAnswerOk('day', body.day);
  const noteWrong = !moneyAnswerOk('note', body.note);
  const good = what !== null && isMoneyAmount(amount) && !dayWrong && !noteWrong;
  return (
    <DialogFrame title={entry ? t.changeTitle : t.add} icon={RUPEE} wide="text" busy={busy} error={error} onClose={props.onClose}>
      <Pick
        label={t.way}
        big
        options={MONEY_WAYS.map((value) => ({ value, label: t.waysLong[value] }))}
        value={way}
        onChange={(next) => {
          if (!next || next === way) return;
          setWay(next);
          if (what && !MONEY_FOR[next].includes(what)) setWhat(null);
        }}
      />
      <Pick label={t.whatFor[way]} options={MONEY_FOR[way].map((value) => ({ value, label: t.for[value] }))} value={what} onChange={setWhat} />
      <Rupees label={t.amount} value={amount} onChange={setAmount} />
      <TextField label={t.day} value={day} inputMode="numeric" autoComplete="off" placeholder="DD/MM/YYYY" error={day.length === 10 && dayWrong ? t.dayWrong : undefined} onChange={(e) => setDay(typeDay(e.target.value))} />
      <TextField label={t.note} value={note} maxLength={120} autoComplete="off" placeholder={t.notePh} error={noteWrong ? t.noteWrong : undefined} onChange={(e) => setNote(e.target.value)} />
      <Button fullWidth disabled={busy || !good} aria-busy={busy} onClick={() => void save(entry ? `/${entry.id}` : '', body)}>
        {t.save}
      </Button>
    </DialogFrame>
  );
}

/** What the whole project may cost. Emptied = taken away again. */
export function PlanCostDialog({ plan, ...props }: Props & { plan: number | null }) {
  const t = usePreferences().messages.projectMoney;
  const { busy, error, save } = useSave(props);
  const [amount, setAmount] = useState<number | null>(plan);
  const good = amount === null ? plan !== null : isMoneyAmount(amount);
  return (
    <DialogFrame title={t.plan} icon={RUPEE} busy={busy} error={error} onClose={props.onClose}>
      <p className={property.nowText}>{t.planSub}</p>
      <Rupees label={t.plan} value={amount} onChange={setAmount} />
      <Button fullWidth disabled={busy || !good} aria-busy={busy} onClick={() => void save('/plan', { amount })}>
        {t.save}
      </Button>
    </DialogFrame>
  );
}
