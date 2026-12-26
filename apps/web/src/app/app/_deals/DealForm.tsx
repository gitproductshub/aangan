'use client';

import { DEAL_KINDS, type DealKind, isDealFee, isFullName, isRupees, LIMITS } from '@aangan/validation';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button } from '../../../components/Button';
import { Icon, ICON } from '../../../components/icons';
import { OneLine } from '../../../components/OneLine';
import { OptionGroup } from '../../../components/OptionGroup';
import { usePreferences } from '../../../components/PreferencesProvider';
import { TextArea } from '../../../components/TextArea';
import { TextField } from '../../../components/TextField';
import { useToast } from '../../../components/Toast';
import { api } from '../../../lib/api';
import { priceText, rupees } from '../../../lib/money';
import { goBack } from '../../../lib/page-before';
import { endUnfinished, useUnfinished } from '../../../lib/unfinished';
import type { CustomerFull, CustomerLine } from '../_customers/customer-types';
import { NOWHERE, placeOf, PlacePick, type Where } from '../_customers/PlacePick';
import help from '../_help/Help.module.css';
import { Ask, Star } from '../_property/Ask';
import { NumberField } from '../_property/fields';
import property from '../_property/Property.module.css';
import { type DealFull, dealWrong, type FeeDraft } from './deal-types';
import styles from './Deals.module.css';
import { FeeFields, firstFee } from './FeeFields';

interface Draft {
  kind: DealKind;
  name: string;
  customerId: string | null;
  where: Where;
  amount: number | null;
  fee: FeeDraft;
  note: string;
}
const NEW: Draft = { kind: 'BUY', name: '', customerId: null, where: NOWHERE, amount: null, fee: firstFee('BUY'), note: '' };
const draftOf = (d: DealFull): Draft => ({ kind: d.kind, name: d.name, customerId: d.customerId, where: { listingId: d.property?.id ?? null, place: d.place ?? '' }, amount: d.amount, fee: d.feeKind ? { feeKind: d.feeKind, fee: d.fee } : firstFee(d.kind), note: d.note ?? '' });

/** Start a deal, or change one: whom it is for is enough, price and commission can come later. */
export function DealForm({ deal, customer }: { deal?: DealFull; /** Started from the page of this customer. */ customer?: CustomerFull }) {
  const { messages } = usePreferences();
  const t = messages.deal;
  const router = useRouter();
  const toast = useToast();
  const [draft, setDraft] = useState<Draft>(() => (deal ? draftOf(deal) : customer ? { ...NEW, kind: customer.purpose === 'RENT' ? 'RENT' : 'BUY', fee: firstFee(customer.purpose === 'RENT' ? 'RENT' : 'BUY'), name: customer.name, customerId: customer.id } : NEW));
  const [usual, setUsual] = useState<Partial<Record<DealKind, FeeDraft | null>>>({});
  const [dirty, setDirty] = useState(false);
  const [left, setLeft] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useUnfinished(dirty, 'page', { hold: busy });
  // His own percent of the last deal of this kind stands there already ("broker apna % khud daalta hai").
  useEffect(() => {
    if (deal) return;
    void api<Record<DealKind, FeeDraft | null>>('/broker/deals/usual').then((res) => {
      if (!res.ok) return;
      setUsual(res.data);
      setDraft((now) => (now.fee.fee === firstFee(now.kind).fee && res.data[now.kind] ? { ...now, fee: res.data[now.kind] ?? now.fee } : now));
    });
  }, [deal]);
  const set = (next: Partial<Draft>) => {
    setDirty(true);
    setError(null);
    setDraft((now) => ({ ...now, ...next }));
  };
  const { kind, name, amount, fee, where } = draft;
  const rent = kind === 'RENT';
  const nameGood = isFullName(name);
  const amountGood = amount === null || isRupees(amount);
  const must = deal?.stage === 'DONE';
  const feeGood = fee.fee === null ? !must : isDealFee(fee.feeKind, fee.fee, kind);
  const missing = !nameGood ? messages.book.nameMissing : !amountGood || (must && amount === null) ? t.priceWrong : !feeGood ? t.feeWrong : null;

  const save = async () => {
    setBusy(true);
    setError(null);
    const body = { kind, name, customerId: draft.customerId, ...placeOf(where), amount, feeKind: fee.fee === null ? null : fee.feeKind, fee: fee.fee, note: draft.note.trim() || null };
    const res = await api<{ id: string }>(deal ? `/broker/deals/${deal.id}` : '/broker/deals', { method: 'POST', body });
    if (!res.ok) {
      setBusy(false);
      setError(dealWrong(res.error.code, t.wrong));
      return;
    }
    toast(t.saved);
    await endUnfinished();
    if (deal) goBack(`/app/deals/${deal.id}/edit`, router.replace);
    else router.replace(`/app/deals/${res.data.id}`);
  };

  return (
    <div className={help.form}>
      <div className={help.column}>
        <Ask title={t.q.kind} star>
          <OptionGroup label={t.q.kind} options={DEAL_KINDS.map((value) => ({ value, label: t.kindLong[value] }))} value={kind} onChange={(next: DealKind) => next !== kind && set({ kind: next, fee: usual[next] ?? (next === 'RENT' || rent ? firstFee(next) : fee) })} />
        </Ask>
        <Ask title={t.q.who} star>
          <TextField label={messages.book.name} value={name} maxLength={LIMITS.fullName} autoComplete="off" readOnly={draft.customerId !== null} onChange={(e) => set({ name: e.target.value })} onBlur={() => setLeft(true)} error={left && !nameGood ? messages.book.nameMissing : undefined} />
          <FromBook name={name} chosen={draft.customerId !== null} onChoose={(c) => set({ customerId: c?.id ?? null, name: c?.name ?? '' })} />
        </Ask>
        <Ask title={t.q.where}>
          <div className={styles.where}>
            <PlacePick label={t.q.where} words={t.whereWords} value={where} also={deal?.property} onChange={(next, chosen) => set({ where: next, ...(amount === null && chosen?.price && (chosen.purpose === 'RENT') === rent ? { amount: chosen.price } : {}) })} />
          </div>
        </Ask>
      </div>
      <div className={help.column}>
        <Ask title={t.q.price} star={must}>
          <NumberField label={rent ? t.rentPrice : t.priceSale} prefix="₹" digits={10} value={amount} onChange={(next) => set({ amount: next })} help={amount ? (rent ? rupees(amount) : priceText(amount, messages.money)) : undefined} error={amountGood ? undefined : t.priceWrong} />
        </Ask>
        <Ask title={t.q.fee} star={must}>
          <FeeFields kind={kind} amount={amount} value={fee} onChange={(next) => set({ fee: next })} />
          <p className={styles.record}>{t.record}</p>
        </Ask>
        <Ask title={t.q.note}>
          <TextArea label={t.q.note} rows={3} value={draft.note} placeholder={messages.enquiry.notePh} maxLength={LIMITS.note} autoComplete="off" onChange={(e) => set({ note: e.target.value })} />
        </Ask>
        <div className={`${property.card} ${property.foot}`}>
          {error ? (
            <OneLine className={property.wrongLine} role="alert">
              {error}
            </OneLine>
          ) : null}
          {missing ? (
            <OneLine className={property.leftLine} role="status">
              <Star /> {missing}
            </OneLine>
          ) : null}
          <Button fullWidth disabled={missing !== null || busy || (deal !== undefined && !dirty)} aria-busy={busy} onClick={() => void save()}>
            {t.save}
          </Button>
        </div>
      </div>
    </div>
  );
}

/** While the name is typed: his own customers with this name, one tap ties the deal to one of them. */
function FromBook({ name, chosen, onChoose }: { name: string; chosen: boolean; onChoose: (customer: { id: string; name: string } | null) => void }) {
  const { messages } = usePreferences();
  const t = messages.deal;
  const [found, setFound] = useState<CustomerLine[]>([]);
  const q = name.trim();
  useEffect(() => {
    setFound([]);
    if (chosen || q.length < 2) return;
    let old = false;
    const id = window.setTimeout(() => {
      void api<{ items: CustomerLine[] }>(`/broker/customers?${new URLSearchParams({ q, limit: '10' })}`).then((res) => {
        if (res.ok && !old) setFound(res.data.items.slice(0, 3));
      });
    }, 300);
    return () => {
      old = true;
      window.clearTimeout(id);
    };
  }, [q, chosen]);
  if (chosen)
    return (
      <p className={styles.tied}>
        <span>{t.fromBook}</span>
        <button type="button" onClick={() => onChoose(null)}>
          <Icon path={ICON.close} size={15} />
          {t.notBook}
        </button>
      </p>
    );
  if (found.length === 0) return null;
  return (
    <div role="group" aria-label={t.fromBook} className={styles.found}>
      <p>{t.fromBook}</p>
      {found.map((c) => (
        <button key={c.id} type="button" onClick={() => onChoose(c)}>
          <b>{c.name}</b>
          <small>{c.phone ? `+91 ${c.phone.slice(0, 5)} ${c.phone.slice(5)}` : messages.book.noPhone}</small>
        </button>
      ))}
    </div>
  );
}
