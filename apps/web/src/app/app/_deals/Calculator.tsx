'use client';

import { feeOf, isDealFee, isRupees } from '@aangan/validation';
import { useState } from 'react';
import { OptionGroup } from '../../../components/OptionGroup';
import { usePreferences } from '../../../components/PreferencesProvider';
import { priceText, rupees } from '../../../lib/money';
import book from '../_customers/Customers.module.css';
import help from '../_help/Help.module.css';
import { Ask } from '../_property/Ask';
import { NumberField, Pick } from '../_property/fields';
import property from '../_property/Property.module.css';
import styles from './Deals.module.css';
import { DealTabs } from './DealTabs';

/** His part of the commission in percent when another broker is with him. */
const SHARES = [100, 50, 60, 70, 40, 30] as const;
const PERCENTS = [0, 1, 1.5, 2];
const MONTHS = [0, 0.5, 1, 2];

/** "Brokerage / Commission calculator" (P4; Phase 5.4): both sides of a sale or a rent, and the part of another broker. Nothing is saved. */
export function Calculator() {
  const { messages } = usePreferences();
  const t = messages.deal;
  const c = t.count;
  const [rent, setRent] = useState(false);
  const [amount, setAmount] = useState<number | null>(null);
  const [from, setFrom] = useState<{ buyer: number | null; owner: number | null }>({ buyer: 1, owner: 1 });
  const [share, setShare] = useState<number>(100);
  const kind = rent ? 'RENT' : 'BUY';
  const feeKind = rent ? 'MONTHS' : 'PERCENT';
  const part = (fee: number | null) => (fee && isRupees(amount) && isDealFee(feeKind, fee, kind) ? (feeOf(feeKind, fee, amount) ?? 0) : 0);
  const [buyer, owner] = [part(from.buyer), part(from.owner)];
  const total = buyer + owner;
  const mine = Math.round((total * share) / 100);
  const side = (who: 'buyer' | 'owner') => {
    const label = who === 'owner' ? c.owner : rent ? c.tenant : c.buyer;
    const fee = from[who];
    const set = (next: number | null) => setFrom((now) => ({ ...now, [who]: next }));
    return (
      <Ask key={`${who}${feeKind}`} title={label}>
        <Pick bare label={label} options={(rent ? MONTHS : PERCENTS).map((value) => ({ value, label: value === 0 ? c.nothing : rent ? (value === 1 ? t.monthOne : value === 0.5 ? t.monthHalf : `${value} ×`) : `${value}%` }))} value={fee} onChange={set} />
        <NumberField label={rent ? t.feeMonths : t.feePercent} prefix={rent ? undefined : '%'} decimals digits={2} value={fee} onChange={set} help={part(fee) > 0 ? rupees(part(fee)) : undefined} error={fee && !isDealFee(feeKind, fee, kind) ? t.feeWrong : undefined} />
      </Ask>
    );
  };
  return (
    <div className={book.page}>
      <DealTabs value="count" />
      <div className={help.form}>
        <div className={help.column}>
          <Ask title={c.kind}>
            <OptionGroup
              label={c.kind}
              options={[
                { value: 'sale', label: c.sale },
                { value: 'rent', label: c.rent },
              ]}
              value={rent ? 'rent' : 'sale'}
              onChange={(next: 'sale' | 'rent') => {
                setRent(next === 'rent');
                setAmount(null);
                setFrom({ buyer: 1, owner: next === 'rent' ? 0 : 1 });
              }}
            />
            <NumberField key={kind} label={rent ? t.rentPrice : t.priceSale} prefix="₹" digits={10} value={amount} onChange={setAmount} help={amount ? (rent ? rupees(amount) : priceText(amount, messages.money)) : undefined} error={amount !== null && !isRupees(amount) ? t.priceWrong : undefined} />
          </Ask>
          {side('buyer')}
          {side('owner')}
        </div>
        <div className={help.column}>
          <Ask title={c.share}>
            <Pick bare label={c.share} options={SHARES.map((value) => ({ value: value as number, label: value === 100 ? c.alone : value === 50 ? c.half : c.other.replace('{n}', String(value)) }))} value={share} onChange={(next) => setShare(next ?? 100)} />
          </Ask>
          <section className={`${property.card} ${property.part} ${styles.result}`} aria-label={c.mine} aria-live="polite">
            <p>{c.mine}</p>
            <b>{rupees(mine)}</b>
            {total === 0 ? (
              <p>{c.start}</p>
            ) : (
              <dl className={book.facts}>
                {[
                  [rent ? c.tenant : c.buyer, buyer],
                  [c.owner, owner],
                  [c.total, total],
                  ...(share === 100 ? [] : [[c.his, total - mine]]),
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{rupees(Number(value))}</dd>
                  </div>
                ))}
              </dl>
            )}
          </section>
          <p className={styles.record}>{t.record}</p>
        </div>
      </div>
    </div>
  );
}
