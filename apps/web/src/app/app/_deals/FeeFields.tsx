'use client';

import { type DealKind, dealFeesOf, feeOf, isDealFee } from '@aangan/validation';
import { useMessages } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import { rupees } from '../../../lib/money';
import { NumberField, Pick } from '../_property/fields';
import type { FeeDraft } from './deal-types';

/** Tapped more often than typed; one month of rent is usual (V4-7). */
const PERCENTS = [1, 1.5, 2];
export const firstFee = (kind: DealKind): FeeDraft => (kind === 'RENT' ? { feeKind: 'MONTHS', fee: 1 } : { feeKind: 'PERCENT', fee: null });

/** What he gets: percent of the price or months of the rent, or a plain amount; the rupees stand below at once. */
export function FeeFields({ kind, amount, value: { feeKind, fee }, onChange }: { kind: DealKind; amount: number | null; value: FeeDraft; onChange: (value: FeeDraft) => void }) {
  const t = useMessages().deal;
  const good = fee !== null && isDealFee(feeKind, fee, kind);
  const total = good && feeKind !== 'AMOUNT' ? feeOf(feeKind, fee, amount) : null;
  const months = feeKind === 'MONTHS';
  const picks = months ? [0.5, 1].map((value) => ({ value, label: value === 1 ? t.monthOne : t.monthHalf })) : PERCENTS.map((value) => ({ value, label: `${value}%` }));
  return (
    <>
      <Pick bare label={t.commission} options={dealFeesOf(kind).map((value) => ({ value, label: t.feeKinds[value] }))} value={feeKind} onChange={(next) => next && onChange({ feeKind: next, fee: next === firstFee(kind).feeKind ? firstFee(kind).fee : null })} />
      {feeKind === 'AMOUNT' ? null : <Pick bare label={months ? t.feeMonths : t.feePercent} options={picks} value={fee} onChange={(next) => onChange({ feeKind, fee: next })} />}
      <NumberField
        key={feeKind}
        label={months ? t.feeMonths : feeKind === 'PERCENT' ? t.feePercent : t.feeAmount}
        prefix={feeKind === 'AMOUNT' ? '₹' : feeKind === 'PERCENT' ? '%' : undefined}
        decimals={feeKind !== 'AMOUNT'}
        digits={feeKind === 'AMOUNT' ? 9 : 2}
        value={fee}
        onChange={(next) => onChange({ feeKind, fee: next })}
        help={total !== null ? fill(t.isOf, { m: rupees(total) }) : undefined}
        error={fee !== null && !good ? t.feeWrong : undefined}
      />
    </>
  );
}
