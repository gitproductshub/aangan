'use client';

import { type ReactNode, useCallback, useRef, useState } from 'react';
import { Icon } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { CALL, Lister, WHATSAPP } from '../../../components/property/Lister';
import look from '../../../components/property/Look.module.css';
import { SkeletonList } from '../../../components/Skeleton';
import { useToast } from '../../../components/Toast';
import type { Messages } from '../../../i18n/en';
import { api } from '../../../lib/api';
import { initials } from '../../../lib/panel-nav';
import { useRefresh } from '../_admin/useRefresh';
import type { OpenPage } from '../_find/find-types';
import { type AskAbout, AskDialog } from './AskDialog';
import { AutoReply, ContactLinks } from './ContactLinks';
import { type EnquiryFull, stillUp, wordsOf } from './enquiry-types';
import { VisitCard } from './VisitCard';

/** On the page of a property: Call, WhatsApp and a visit (V3-4), in the card of the website. */
export function ContactCard({ listing, start = false, about, children }: { listing: Pick<OpenPage, 'id' | 'by' | 'asked' | 'broker'>; /** He tapped Call on the website: it goes on at once. */ start?: boolean; about: ReactNode; children: ReactNode }) {
  const { messages } = usePreferences();
  const { asked, broker } = listing;
  const t = wordsOf(messages, broker ? 'broker' : 'owner');
  return (
    <ContactBox
      about={{ listingId: listing.id }}
      asked={asked}
      words={t}
      start={start}
      head={(e) => (
        <>
          <Lister by={listing.by} known={e ? { face: initials(e.name ?? '?'), role: t.owner, name: e.name ?? t.away } : undefined} />
          {about}
        </>
      )}
    >
      {children}
    </ContactBox>
  );
}

/** The number opens after the enquiry and stays open. `head`: whom it goes to, before and after; `children` stands under the buttons. */
export function ContactBox({ about, asked, words: t, start, head, children }: { about: AskAbout; /** His enquiry, when he asked before. */ asked: string | null; words: Messages['enquiry']; start: boolean; head: (enquiry: EnquiryFull | null) => ReactNode; children?: ReactNode }) {
  const { messages } = usePreferences();
  const { site: s } = messages;
  const toast = useToast();
  const box = useRef<HTMLElement>(null);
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
      <section ref={box} className={look.contact} aria-label={t.ask}>
        {enquiry ? (
          <>
            {head(enquiry)}
            <ContactLinks enquiry={enquiry} page />
            <AutoReply enquiry={enquiry} />
          </>
        ) : asked ? (
          <SkeletonList rows={2} label={messages.common.loading} />
        ) : (
          <>
            {head(null)}
            <hr />
            <div className={look.two}>
              <button type="button" className={look.call} aria-haspopup="dialog" onClick={ask}>
                <Icon path={CALL} size={18} />
                {t.call}
              </button>
              <button type="button" className={look.whatsapp} aria-haspopup="dialog" onClick={ask}>
                <Icon path={WHATSAPP} size={18} />
                {t.whatsapp}
              </button>
            </div>
            <p className={look.note}>{t.askSub}</p>
            <button type="button" className={look.ask} aria-haspopup="dialog" onClick={ask}>
              {s.one.enquire}
            </button>
            {'shopId' in about ? null : (
              <button type="button" className={look.ask} aria-haspopup="dialog" onClick={() => setAsking('visit')}>
                {t.visit.book}
              </button>
            )}
          </>
        )}
        {children}
      </section>
      {enquiry && !enquiry.toShop ? <VisitCard enquiry={enquiry} open={stillUp(enquiry)} words={t.visit} start={visiting} onChanged={load} /> : null}
      {asking ? (
        <AskDialog
          about={about}
          words={t}
          onClose={() => setAsking(null)}
          onDone={([done = null]) => {
            setVisiting(asking === 'visit');
            setAsking(null);
            setEnquiry(done);
            if (asking === 'number') toast(t.opened);
            // On a phone this card is at the end of the page; the page moves again once the dialog is gone.
            requestAnimationFrame(() => box.current?.scrollIntoView?.({ block: 'center', behavior: 'smooth' }));
          }}
        />
      ) : null}
    </>
  );
}
