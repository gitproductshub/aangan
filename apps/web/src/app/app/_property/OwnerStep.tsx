'use client';

import { cleanText, LIMITS, WHOSE, type Whose } from '@aangan/validation';
import { useState } from 'react';
import { Icon } from '../../../components/icons';
import { PhoneField } from '../../../components/PhoneField';
import { usePreferences } from '../../../components/PreferencesProvider';
import { TextField } from '../../../components/TextField';
import { fill } from '../../../i18n/config';
import { PhoneLinks } from '../_enquiry/ContactLinks';
import { LOCK } from '../StateScreen';
import { Ask } from './Ask';
import styles from './Property.module.css';
import { FORM_ICON, headOf, type ListingFull } from './property-types';
import type { StepProps } from './steps';

const PERSON = 'M8 7a4 4 0 1 0 8 0a4 4 0 0 0-8 0M6 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2';
const MARK: Record<Whose, string> = { OWNER: PERSON, MINE: FORM_ICON.HOME };

const OnlyYou = ({ text }: { text: string }) => (
  <p className={styles.onlyYou}>
    <Icon path={LOCK} size={16} strokeWidth={2} />
    {text}
  </p>
);

/** A broker says first whose property it is (P4; Phase 5.2). Name and number of an owner are only for him: nobody else gets them (V3-9). */
export function OwnerStep({ listing, set }: StepProps) {
  const { messages } = usePreferences();
  const t = messages.property;
  const [left, setLeft] = useState(false);
  const name = listing.ownerName ?? '';
  return (
    <>
      <Ask star title={t.source.ask}>
        <div role="group" aria-label={t.source.ask} className={styles.whose}>
          {WHOSE.map((whose) => (
            <button key={whose} type="button" aria-pressed={whose === listing.whose} className={styles.type} onClick={() => whose !== listing.whose && set(whose === 'MINE' ? { whose, ownerName: null, ownerPhone: null } : { whose })}>
              <span className={styles.typeMark}>
                <Icon path={MARK[whose]} size={28} strokeWidth={1.7} />
              </span>
              <span>
                {t.source[whose][0]}
                <small>{t.source[whose][1]}</small>
              </span>
            </button>
          ))}
        </div>
      </Ask>
      {listing.whose === 'OWNER' ? (
        <Ask star title={t.source.who}>
          <OnlyYou text={t.source.private} />
          <TextField label={t.fields.ownerName} value={name} maxLength={LIMITS.fullName} autoComplete="off" onChange={(e) => set({ ownerName: e.target.value || null })} onBlur={() => setLeft(true)} error={left && !cleanText(name) ? t.source.needName : undefined} />
          <PhoneField label={t.fields.ownerPhone} autoComplete="off" value={listing.ownerPhone ?? ''} onChange={(phone) => set({ ownerPhone: phone || null })} />
        </Ask>
      ) : null}
    </>
  );
}

/** On the broker's own page of the property: its owner, with call and WhatsApp. */
export function OwnerCard({ listing }: { listing: ListingFull }) {
  const { messages, locale } = usePreferences();
  const t = messages.property.source;
  if (!listing.byBroker || !listing.whose) return null;
  const { ownerName, ownerPhone } = listing;
  return (
    <section className={`${styles.card} ${styles.part}`} aria-label={t.title}>
      <div className={styles.ownerHead}>
        <span className={styles.ownerMark}>
          <Icon path={MARK[listing.whose]} size={22} strokeWidth={1.9} />
        </span>
        <div>
          <h3 className={styles.partTitle}>{ownerName ?? t[listing.whose][0]}</h3>
          <p className={styles.ownerSub}>{ownerName ? t.title : t.mineSub}</p>
        </div>
      </div>
      {listing.whose === 'OWNER' ? (
        <>
          {ownerPhone ? (
            <div className={styles.ownerPhone}>
              <PhoneLinks phone={`+91${ownerPhone}`} words={fill(t.hello, { n: ownerName ?? '', w: headOf(listing, messages, locale) })} />
            </div>
          ) : (
            <p className={styles.nowText}>{t.noPhone}</p>
          )}
          <OnlyYou text={t.only} />
        </>
      ) : null}
    </section>
  );
}
