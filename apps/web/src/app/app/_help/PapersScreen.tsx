'use client';

import { cleanPhoneInput, LIMITS } from '@aangan/validation';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '../../../components/Button';
import { OptionGroup } from '../../../components/OptionGroup';
import { useMessages } from '../../../components/PreferencesProvider';
import { TextField } from '../../../components/TextField';
import { useUnfinished } from '../../../lib/unfinished';
import { Ask } from '../_property/Ask';
import { NumberField, Pick } from '../_property/fields';
import property from '../_property/Property.module.css';
import styles from './Help.module.css';
import { EMPTY, type PaperKind, type PaperText, type RentPaper, writeDate } from './papers';
import { PaperSheet } from './PaperSheet';
import { Steps } from './Steps';

/**
 * Rent papers (P5 Rent): the draft of a rent agreement and the tenant information for the police. What is typed stays on this screen
 * and goes nowhere; the browser prints it or saves it as PDF. An empty answer becomes a line to write on by hand.
 */
export function PapersScreen() {
  const t = useMessages().help.papers;
  const [kind, setKind] = useState<PaperKind>('agreement');
  const [paper, setPaper] = useState<RentPaper>(EMPTY);
  useUnfinished(paper !== EMPTY, 'page');
  const change = (next: Partial<RentPaper>) => setPaper((p) => ({ ...p, ...next }));
  const agreement = kind === 'agreement';
  const line = (key: PaperText, label: string, max: number = LIMITS.address) => <TextField label={label} value={paper[key]} maxLength={max} autoComplete="off" onChange={(e) => change({ [key]: e.target.value })} />;
  const phone = (key: 'ownerPhone' | 'tenantPhone') => <TextField label={t.phone} prefix="+91" inputMode="numeric" value={paper[key]} autoComplete="off" onChange={(e) => change({ [key]: cleanPhoneInput(e.target.value) })} />;
  const from = <TextField label={agreement ? t.from : t.since} inputMode="numeric" placeholder={t.datePh} value={paper.from} autoComplete="off" error={paper.from.length === 10 && !writeDate.isDay(paper.from) ? t.dateWrong : undefined} onChange={(e) => change({ from: writeDate.type(e.target.value, paper.from) })} />;
  const sheet = <PaperSheet kind={kind} paper={paper} />;
  return (
    <div className={styles.papers}>
      <div className={styles.column}>
        <OptionGroup
          label={`${t.agreement}, ${t.police}`}
          options={[
            { value: 'agreement', label: t.agreement },
            { value: 'police', label: t.police },
          ]}
          value={kind}
          onChange={setKind}
        />
        <p className={styles.quiet}>{t.private}</p>
        <Ask title={t.owner}>
          {line('owner', t.name, LIMITS.fullName)}
          {agreement ? null : phone('ownerPhone')}
          {line('ownerAddress', t.address)}
        </Ask>
        <Ask title={t.tenant}>
          {line('tenant', t.name, LIMITS.fullName)}
          {agreement ? null : line('father', t.father, LIMITS.fullName)}
          {agreement ? null : phone('tenantPhone')}
          {line('tenantAddress', t.home)}
          {agreement ? null : line('work', t.work)}
        </Ask>
        <Ask title={t.place}>
          {line('place', t.property)}
          {agreement ? (
            <Pick
              label={t.use}
              options={(['HOME', 'WORK'] as const).map((value) => ({ value, label: t.uses[value] }))}
              value={paper.use}
              onChange={(use) => change({ use })}
            />
          ) : null}
        </Ask>
        {agreement ? (
          <Ask title={t.terms}>
            <div className={property.sizeRow}>
              <NumberField label={t.rent} prefix="₹" digits={10} value={paper.rent} onChange={(rent) => change({ rent })} />
              <NumberField label={t.deposit} prefix="₹" digits={10} value={paper.deposit} onChange={(deposit) => change({ deposit })} />
            </div>
            <div className={property.sizeRow}>
              {from}
              <NumberField label={t.months} digits={2} value={paper.months} onChange={(months) => change({ months })} />
            </div>
            <div className={property.sizeRow}>
              <NumberField label={t.payDay} digits={2} value={paper.payDay} onChange={(payDay) => change({ payDay: payDay !== null && payDay > 31 ? 31 : payDay })} />
              <NumberField label={t.notice} digits={2} value={paper.notice} onChange={(notice) => change({ notice })} />
            </div>
          </Ask>
        ) : (
          <Ask title={t.people}>
            <div className={property.sizeRow}>
              {from}
              <NumberField label={t.count} digits={2} value={paper.people} onChange={(people) => change({ people })} />
            </div>
          </Ask>
        )}
      </div>
      <div className={styles.column}>
        <section className={`${property.card} ${property.part}`}>
          <h3 className={property.partTitle}>{t.preview}</h3>
          <div className={styles.sheet}>{sheet}</div>
          <Button fullWidth className={styles.print} onClick={() => window.print()}>
            {t.print}
          </Button>
        </section>
        <Steps title={t.how} list={t.steps} />
        <p className={styles.quiet}>{t.outside}</p>
      </div>
      {/* The same sheet beside the app: the only thing a printer gets (Help.module.css). */}
      {typeof document === 'undefined' ? null : createPortal(<div className={styles.printed}>{sheet}</div>, document.body)}
    </div>
  );
}
