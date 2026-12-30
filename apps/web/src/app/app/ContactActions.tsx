'use client';

import { Icon } from '../../components/icons';
import { usePreferences } from '../../components/PreferencesProvider';
import { type SupportContact, useSupport } from '../../lib/support-hours';
import styles from './StateScreen.module.css';

const PHONE = 'M5 4h4l2 5l-2.5 1.5a11 11 0 0 0 5 5l1.5-2.5l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2';
const CHAT = 'M3 21l1.65-3.8a9 9 0 1 1 3.4 2.9L3 21M9 10a.5.5 0 0 0 1 0V9a.5.5 0 0 0-1 0v1a5 5 0 0 0 5 5h1a.5.5 0 0 0 0-1h-1a.5.5 0 0 0 0 1';

/** Aangan's own Call / WhatsApp buttons (Common p3). No number set yet = a short note instead of the buttons. */
export const ContactActions = ({ label }: { label?: string }) => <ContactButtons label={label} contact={useSupport()} />;

/** For a page that asked for the numbers already. */
export function ContactButtons({ label, contact }: { label?: string; /** null = it loads. */ contact: SupportContact | null }) {
  const t = usePreferences().messages.panel;
  if (!contact) return null;
  if (!contact.phone && !contact.whatsapp) return <p className={styles.note}>{t.noContact}</p>;
  return (
    <div className={styles.actions}>
      {contact.phone ? (
        <a className={`${styles.action} ${styles.call}`} href={`tel:${contact.phone}`}>
          <Icon path={PHONE} size={20} strokeWidth={1.9} />
          {label ?? t.call}
        </a>
      ) : null}
      {contact.whatsapp ? (
        <a className={`${styles.action} ${styles.whatsapp}`} href={`https://wa.me/${contact.whatsapp.replace('+', '')}`} target="_blank" rel="noopener noreferrer">
          <Icon path={CHAT} size={20} strokeWidth={1.9} />
          {t.whatsapp}
        </a>
      ) : null}
    </div>
  );
}
