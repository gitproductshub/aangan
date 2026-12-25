'use client';

import { type ReactNode, useCallback, useState } from 'react';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { useToast } from '../../../components/Toast';
import { ADD_ICON, initials } from '../../../lib/panel-nav';
import { api } from '../../../lib/api';
import { useRefresh } from '../_admin/useRefresh';
import property from '../_property/Property.module.css';
import { Icon } from '../../../components/icons';
import { AskDialog } from './AskDialog';
import { AutoReply, ContactLinks, PHONE, WHATSAPP } from './ContactLinks';
import type { EnquiryFull } from './enquiry-types';
import styles from './Enquiry.module.css';
import { VisitCard } from './VisitCard';

/** On the page of a property: Call, WhatsApp and a visit (V3-4). The number opens after the enquiry and stays open. */
export function ContactCard({ listingId, asked, broker, start = false, children }: { listingId: string; /** The enquiry of this member, if there is one. */ asked: string | null; /** The owner gave it to a broker. */ broker: boolean; /** He tapped Call on the website: it goes on at once. */ start?: boolean; children: ReactNode }) {
  const { messages } = usePreferences();
  const t = broker ? { ...messages.enquiry, ...messages.enquiry.ofBroker } : messages.enquiry;
  const toast = useToast();
  const [enquiry, setEnquiry] = useState<EnquiryFull | null>(null);
  const [asking, setAsking] = useState<'number' | 'visit' | null>(start && asked === null ? 'number' : null);
  const [visiting, setVisiting] = useState(false);
  const id = enquiry?.id ?? asked;
  const load = useCallback(async () => {
    if (!id) return;
    const res = await api<EnquiryFull>(`/enquiries/${id}`);
    if (res.ok) setEnquiry(res.data);
  }, [id]);
  useRefresh(load);
  const ask = () => setAsking('number');
  return (
    <>
      <section className={`${property.card} ${property.part}`} aria-label={t.ask}>
        {enquiry ? (
          <>
            <div className={styles.person}>
              <span className={styles.face} aria-hidden="true">
                {initials(enquiry.name ?? '?')}
              </span>
              <div>
                <p className={styles.role}>{t.owner}</p>
                <h3 className={styles.name}>{enquiry.name ?? t.away}</h3>
              </div>
            </div>
            <ContactLinks enquiry={enquiry} />
            <AutoReply enquiry={enquiry} />
          </>
        ) : asked ? (
          <SkeletonList rows={2} label={messages.common.loading} />
        ) : (
          <>
            <h3 className={property.partTitle}>{t.ask}</h3>
            <p className={property.nowText}>{t.askSub}</p>
            <div className={styles.two}>
              <button type="button" className={`${styles.big} ${styles.call}`} aria-haspopup="dialog" onClick={ask}>
                <Icon path={PHONE} size={19} strokeWidth={1.9} />
                {t.call}
              </button>
              <button type="button" className={styles.big} aria-haspopup="dialog" onClick={ask}>
                <Icon path={WHATSAPP} size={20} strokeWidth={1.8} />
                {t.whatsapp}
              </button>
            </div>
            <button type="button" className={`${styles.big} ${styles.wide}`} aria-haspopup="dialog" onClick={() => setAsking('visit')}>
              <Icon path={ADD_ICON.visit} size={19} strokeWidth={1.9} />
              {t.visit.book}
            </button>
          </>
        )}
        {children}
      </section>
      {enquiry ? <VisitCard enquiry={enquiry} start={visiting} onChanged={load} /> : null}
      {asking ? (
        <AskDialog
          listingId={listingId}
          broker={broker}
          onClose={() => setAsking(null)}
          onDone={(done) => {
            setVisiting(asking === 'visit');
            setAsking(null);
            setEnquiry(done);
            if (asking === 'number') toast(t.opened);
          }}
        />
      ) : null}
    </>
  );
}
