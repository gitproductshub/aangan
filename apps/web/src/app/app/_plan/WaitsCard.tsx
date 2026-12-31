'use client';

import Link from 'next/link';
import { Icon } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import { dateText } from '../../../lib/date';
import { LOCK } from '../_diary/DiaryFrame';
import enquiry from '../_enquiry/Enquiry.module.css';
import { useMember } from '../member-context';
import property from '../_property/Property.module.css';
import styles from './Plan.module.css';
import { nextFirst } from './plan-types';

/** Instead of name and number: a customer over the number of the plan (Phase 11.1). He is safe and opens by himself. */
export function WaitsCard({ at }: { at: string }) {
  const { messages } = usePreferences();
  const { waits: t, askedOn } = messages.enquiry;
  // Who looks after customers in a team does not see the plan of the company.
  const team = useMember().team !== undefined;
  return (
    <section className={`${property.card} ${property.part}`} aria-label={t.title}>
      <div className={enquiry.person}>
        <span className={enquiry.face} aria-hidden="true">
          <Icon path={LOCK} size={22} strokeWidth={1.9} />
        </span>
        <div>
          <h2 className={enquiry.name}>{t.title}</h2>
          <p className={enquiry.role}>{fill(askedOn, { d: dateText(at) })}</p>
        </div>
      </div>
      <p className={property.nowText}>{fill(t.sub, { d: nextFirst() })}</p>
      {team ? null : (
        <Link href="/app/plan" className={`${styles.change} ${styles.wideChange} ${styles.go}`}>
          {t.plan}
        </Link>
      )}
    </section>
  );
}
