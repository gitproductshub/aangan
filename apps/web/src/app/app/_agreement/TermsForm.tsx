'use client';

import { AGREEMENT_DAYS, FEE_KINDS, isAgreementWords, isFee, isSplit, LIMITS, type ListingPurpose } from '@aangan/validation';
import { useMessages } from '../../../components/PreferencesProvider';
import { TextArea } from '../../../components/TextArea';
import { fill } from '../../../i18n/config';
import { rupees } from '../../../lib/money';
import { Ask } from '../_property/Ask';
import { NumberField, Pick } from '../_property/fields';
import { type AgreementKind, ofBrokers, type Terms } from './agreement-types';

export type Draft = Omit<Terms, 'fee' | 'words'> & { fee: number | null; words: string };
/** One month of rent is usual (V4-7); the percent of a sale everybody chooses himself. 90 days as in the example of the PDF. */
export const firstTerms = (kind: AgreementKind, purpose: ListingPurpose, price: number | null): Draft => (kind === 'WORK' ? { feeKind: 'AMOUNT', fee: null, days: 90, exclusive: false, words: '' } : purpose === 'RENT' && !ofBrokers(kind) ? { feeKind: 'AMOUNT', fee: price, days: 90, exclusive: false, words: '' } : { feeKind: 'PERCENT', fee: null, days: 90, exclusive: false, words: '' });
/** Between two brokers it is a part of the commission, not of the price (P4 Network). */
const feeFits = (d: Draft, kind: AgreementKind, purpose: ListingPurpose): boolean => d.fee !== null && (ofBrokers(kind) ? isSplit(d.feeKind, d.fee) : isFee(d.feeKind, d.fee, purpose));
/** null = something is still missing or wrong. */
export const termsFrom = (d: Draft, kind: AgreementKind, purpose: ListingPurpose): Terms | null => (d.fee !== null && feeFits(d, kind, purpose) && isAgreementWords(d.words.trim()) && (kind !== 'WORK' || d.words.trim()) ? { ...d, fee: d.fee, words: d.words.trim() || null } : null);
/** Tapped more often than typed. */
const PERCENTS = [1, 1.5, 2];
const PARTS = [50, 40, 30];

/** The terms of an agreement (V4-3): brokerage, how long, who may sell it, own words. */
export function TermsForm({ kind, purpose, value: d, onChange }: { kind: AgreementKind; purpose: ListingPurpose; value: Draft; onChange: (next: Draft) => void }) {
  const t = useMessages().agreement;
  const brokers = ofBrokers(kind);
  const f = { ...t.form, ...(brokers && t.b2b.form), ...(kind === 'NEED' && t.need.form), ...(kind === 'PROJECT' && t.share.form), ...(kind === 'WORK' && t.work.form) };
  /** The work on a project: its price is one sum of rupees, and what is done comes first. */
  const work = kind === 'WORK';
  const rent = purpose === 'RENT' && !brokers;
  const percent = d.feeKind === 'PERCENT';
  const good = feeFits(d, kind, purpose);
  const set = (next: Partial<Draft>) => onChange({ ...d, ...next });
  const words = (
    <Ask title={f.words} star={work}>
      <TextArea label={work ? t.work.words : t.words} rows={3} style={{ minHeight: 88 }} value={d.words} placeholder={f.wordsPh} help={f.wordsHelp} error={isAgreementWords(d.words.trim()) ? undefined : f.wordsWrong} maxLength={LIMITS.agreementWords} autoComplete="off" onChange={(e) => set({ words: e.target.value })} />
    </Ask>
  );
  return (
    <>
      {work ? words : null}
      <Ask title={f.kind} star>
        {rent || work ? null : <Pick bare label={f.kind} options={FEE_KINDS.map((value) => ({ value, label: f.kinds[value] }))} value={d.feeKind} onChange={(kind) => kind && set({ feeKind: kind, fee: null })} />}
        {percent ? <Pick bare label={f.percent} options={(brokers ? PARTS : PERCENTS).map((value) => ({ value, label: `${value}%` }))} value={d.fee} onChange={(fee) => set({ fee })} /> : null}
        <NumberField key={d.feeKind} label={percent ? f.percent : f.amount} prefix={percent ? '%' : '₹'} decimals={percent} digits={percent ? (brokers ? 3 : 2) : 9} value={d.fee} onChange={(fee) => set({ fee })} help={rent ? f.rentHelp : percent || d.fee === null ? f.percentHelp : `${rupees(d.fee)}. ${f.amountHelp}`} error={good ? undefined : percent ? f.needPercent : f.needAmount} />
      </Ask>
      <Ask title={f.days} star>
        <Pick bare label={f.days} options={AGREEMENT_DAYS.map((value) => ({ value, label: fill(t.daysOf, { n: value }) }))} value={d.days} onChange={(days) => days && set({ days })} />
      </Ask>
      {brokers || work || kind === 'PROJECT' ? null : (
      <Ask title={rent ? f.soleRent : f.sole} star>
        <Pick
          bare
          label={rent ? f.soleRent : f.sole}
          options={[
            { value: false, label: f.soleNo },
            { value: true, label: f.soleYes },
          ]}
          value={d.exclusive}
          onChange={(exclusive) => exclusive !== null && set({ exclusive })}
        />
      </Ask>
      )}
      {work ? null : words}
    </>
  );
}
