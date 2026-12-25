'use client';

import Link from 'next/link';
import { useState } from 'react';
import { usePreferences } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { dateText } from '../../../lib/date';
import { AskCard } from '../_property/AskCard';
import styles from '../_property/Property.module.css';
import { Act } from '../_property/PropertyView';
import { TICK } from './ControlTable';
import look from './Listings.module.css';
import type { AdminListingFull } from './listing-types';

/** What members say is wrong with a property (P1 Listing): who, why, and "all fine, it stays". Taking it down is in the card below. */
export function ReportsCard({ listing, onDone }: { listing: AdminListingFull; onDone: () => Promise<void> }) {
  const { messages } = usePreferences();
  const t = messages.listings.reports;
  const toast = useToast();
  const [asking, setAsking] = useState(false);
  return (
    <section className={`${styles.card} ${styles.part} ${styles.nowCard}`}>
      <h3 className={styles.partTitle}>{t.title}</h3>
      <ul className={look.reports}>
        {listing.reports.map((r) => (
          <li key={r.id}>
            <b>{messages.help.report.reasons[r.reason]}</b>
            {r.note ? <p>{r.note}</p> : null}
            {listing.test ? <span>{fill(t.by, { n: r.by.fullName, d: dateText(r.at) })}</span> : (
              <Link href={`/app/members/${r.by.id}`} prefetch={false}>
                {fill(t.by, { n: r.by.fullName, d: dateText(r.at) })}
              </Link>
            )}
          </li>
        ))}
      </ul>
      <div className={styles.acts}>
        <Act icon={TICK} text={t.fine} onClick={() => setAsking(true)} />
      </div>
      {asking ? (
        <AskCard
          title={t.ask}
          sub={t.askSub}
          button={t.fine}
          yes={async () => {
            const res = await api(`/admin/listings/${listing.id}/reports-done`, { method: 'POST', body: {} });
            if (!res.ok) return messages.help.wrong.FAIL;
            toast(t.done);
            setAsking(false);
            void onDone();
            return null;
          }}
          onClose={() => setAsking(false)}
        />
      ) : null}
    </section>
  );
}
