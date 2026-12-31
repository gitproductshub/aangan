'use client';

import type { StaffRight } from '@aangan/validation';
import Link from 'next/link';
import { useState } from 'react';
import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { OptionGroup } from '../../../components/OptionGroup';
import { useToast } from '../../../components/Toast';
import { api } from '../../../lib/api';
import { isHouse } from '../../../lib/house';
import { STAR } from '../../../lib/page-icons';
import care from '../_care/Care.module.css';
import { PEN } from '../_property/DeleteDraft';
import styles from '../_property/Property.module.css';
import { REDO } from '../_property/StillThere';
import support from '../_support/Support.module.css';
import { useMember } from '../member-context';
import { TICK } from './ControlTable';
import { type AdminListingFull, nameOf } from './listing-types';
import { CLOCK } from './MembersTop';
import { ReasonDialog } from './ReasonDialog';

const EYE = 'M10 12a2 2 0 1 0 4 0a2 2 0 0 0-4 0M21 12c-2.400 4-5.400 6-9 6s-6.600-2-9-6c2.400-4 5.400-6 9-6s6.600 2 9 6';
const EYE_OFF = 'M10.600 10.600a2 2 0 0 0 2.800 2.800M16.700 16.700A9 9 0 0 1 12 18c-3.600 0-6.600-2-9-6a18 18 0 0 1 4.300-4.700M9.900 6.200A9 9 0 0 1 12 6c3.600 0 6.600 2 9 6a16 16 0 0 1-2 2.700M3 3l18 18';

const HOW = ['CALL', 'WHATSAPP', 'EMAIL'] as const;

type Step = 'featured' | 'sold' | 'rented' | 'renew' | 'end' | 'hide' | 'show';
const MARK: Record<Step, string> = { featured: STAR, sold: TICK, rented: TICK, renew: REDO, end: CLOCK, hide: EYE_OFF, show: EYE };

/**
 * What Aangan does with the property of a member (P7 "Listing"; Phase 9.7): staff only what their rights and its state allow, Super Admin all of it
 * (P1 Master Control "kisi bhi listing ko edit, hide"; Phase 10.14), each with a reason. Aangan's own property has its own page.
 */
export function ListingSteps({ listing, onDone }: { listing: AdminListingFull; onDone: () => void }) {
  const { messages, locale } = usePreferences();
  const t = messages.listingHelp;
  const toast = useToast();
  const { role, rights } = useMember();
  const [step, setStep] = useState<Step | null>(null);
  const [how, setHow] = useState<(typeof HOW)[number]>('CALL');
  const may = (right: StaffRight) => (role === 'STAFF' ? rights?.includes(right) === true : role === 'SUPER_ADMIN' && right !== 'tickets.work' && !isHouse(listing.owner.id));
  const { status, id } = listing;
  const up = status === 'LIVE' || status === 'HIDDEN';
  const over = status === 'EXPIRED';
  const held = status === 'HELD';
  const correct = may('listings.edit') && (up || over || held || status === 'WAITING');
  const steps: Step[] = [
    ...(may('listings.status') && (up || over || held) ? [listing.purpose === 'RENT' ? ('rented' as const) : ('sold' as const)] : []),
    ...(may('listings.status') && listing.renew ? ['renew' as const] : []),
    // Support only hands it on; Super Admin decides on his page "Featured" (Phase 9.8, 10.13).
    ...(may('tickets.work') && status === 'LIVE' ? ['featured' as const] : []),
    ...(may('listings.status') && up ? ['end' as const] : []),
    ...(may('listings.status') && (up || over) ? ['hide' as const] : []),
    ...(held && (role === 'SUPER_ADMIN' || may('listings.status')) ? ['show' as const] : []),
  ];
  if (!correct && steps.length === 0) return null;
  const line = (icon: string, text: string) => (
    <>
      <span className={care.helpMark} aria-hidden="true">
        <Icon path={icon} size={19} strokeWidth={2} />
      </span>
      <span className={care.helpText}>
        <b>{text}</b>
      </span>
      <Icon path={ICON.chevronRight} size={16} strokeWidth={2.2} />
    </>
  );
  const words = step ? t.steps[step] : [];
  return (
    <section className={`${styles.card} ${styles.part}`} aria-label={t.what}>
      <h3 className={styles.partTitle}>{t.what}</h3>
      <p className={care.quiet}>{t.whatSub}</p>
      <ul className={care.helps}>
        {correct ? (
          <li>
            <Link href={`/app/listings/${id}/correct`} prefetch={false}>
              {line(PEN, t.correct)}
            </Link>
          </li>
        ) : null}
        {steps.map((one) => (
          <li key={one}>
            <button type="button" data-danger={one === 'hide' || undefined} onClick={() => setStep(one)}>
              {line(MARK[one], t.steps[one][0] ?? '')}
            </button>
          </li>
        ))}
      </ul>
      {step ? (
        <ReasonDialog
          key={step}
          title={words[0] ?? ''}
          sub={`${nameOf(listing, messages, locale)}, ${listing.owner.fullName}. ${words[1] ?? ''}`}
          button={words[0] ?? ''}
          danger={step === 'hide'}
          send={(reason) => step === 'featured' ? api('/tickets/featured', { method: 'POST', body: { listingId: id, source: how, words: reason } }) : api(`/admin/listings/${id}/${step === 'rented' ? 'sold' : step}`, { method: 'POST', body: { reason } })}
          onClose={() => setStep(null)}
          onDone={() => {
            setStep(null);
            toast(words[2] ?? '');
            onDone();
          }}
        >
          {step === 'featured' ? (
            <div>
              <p className={support.label}>{messages.tickets.how}</p>
              <OptionGroup label={messages.tickets.how} options={HOW.map((value) => ({ value, label: messages.tickets.sources[value] }))} value={how} onChange={setHow} />
            </div>
          ) : null}
        </ReasonDialog>
      ) : null}
    </section>
  );
}
