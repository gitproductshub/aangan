'use client';

import { Icon } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import look from '../../../components/property/Look.module.css';
import { fill } from '../../../i18n/config';
import type { EnquiryFull } from './enquiry-types';
import { askedText, toWhom, wordsOf } from './enquiry-types';
import styles from './Enquiry.module.css';

export const PHONE = 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2';
export const WHATSAPP = 'M3 21l1.65-3.8a9 9 0 1 1 3.4 2.9zM9 10a.5.5 0 0 0 1 0V9a.5.5 0 0 0-1 0v1a5 5 0 0 0 5 5h1a.5.5 0 0 0 0-1h-1a.5.5 0 0 0 0 1';

/** The number, and the two ways to use it (Common p3: call, wa.me). `onUse`: the owner used it, so he is in contact. */
export function ContactLinks({ enquiry: e, onUse, page }: { enquiry: EnquiryFull; onUse?: () => void; page?: boolean }) {
  const { messages, locale } = usePreferences();
  const t = wordsOf(messages, toWhom(e));
  if (!e.phone) return <p className={styles.quiet}>{e.name ? t.noPhone : t.away}</p>;
  const what = askedText(e, messages, locale);
  const words = what ? (e.side === 'out' ? fill(t.toOwner, { w: what, l: `${window.location.origin}${e.shop ? `/vendors/${e.shop.id}` : e.project ? `/projects/${e.project.id}` : `/app/find/${e.property?.id}`}` }) : fill(t.toBuyer, { w: what })) : '';
  return <PhoneLinks phone={e.phone} words={words} onUse={onUse} page={page} />;
}

/** `page`: on the page of a property, in the look of the website. */
export function PhoneLinks({ phone, words, onUse, page = false }: { phone: string; /** Already written in WhatsApp. */ words: string; onUse?: () => void; page?: boolean }) {
  const t = usePreferences().messages.enquiry;
  const of = page ? look : { number: styles.number, two: styles.two, call: `${styles.big} ${styles.call}`, whatsapp: styles.big };
  return (
    <>
      <a className={of.number} href={`tel:${phone}`} onClick={onUse}>
        {phone.replace(/^(\+91)(\d{5})(\d{5})$/, '$1 $2 $3')}
      </a>
      <div className={of.two}>
        <a className={of.call} href={`tel:${phone}`} onClick={onUse}>
          <Icon path={PHONE} size={19} strokeWidth={1.9} />
          {t.call}
        </a>
        <a className={of.whatsapp} href={`https://wa.me/${phone.replace('+', '')}${words ? `?text=${encodeURIComponent(words)}` : ''}`} target="_blank" rel="noopener noreferrer" onClick={onUse}>
          <Icon path={WHATSAPP} size={20} strokeWidth={1.8} />
          {t.whatsapp}
        </a>
      </div>
    </>
  );
}

/** What the owner tells everybody who asks. */
export function AutoReply({ enquiry: e }: { enquiry: EnquiryFull }) {
  const t = usePreferences().messages.enquiry;
  if (!e.autoReply || !e.name) return null;
  return (
    <blockquote className={styles.words}>
      <b>{fill(t.says, { n: e.name })}</b>
      {e.autoReply}
    </blockquote>
  );
}
