'use client';

import { useEffect, useState } from 'react';
import { Icon } from '../../components/icons';
import { usePreferences } from '../../components/PreferencesProvider';
import { api } from '../../lib/api';
import styles from './StateScreen.module.css';

const PHONE = 'M5 4h4l2 5l-2.5 1.5a11 11 0 0 0 5 5l1.5-2.5l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2';
const CHAT = 'M3 21l1.65-3.8a9 9 0 1 1 3.4 2.9L3 21M9 10a.5.5 0 0 0 1 0V9a.5.5 0 0 0-1 0v1a5 5 0 0 0 5 5h1a.5.5 0 0 0 0-1h-1a.5.5 0 0 0 0 1';

interface Contact {
  phone: string | null;
  whatsapp: string | null;
}

/** Aangan's own Call / WhatsApp buttons (Common p3). No number set yet = a short note instead of the buttons. */
export function ContactActions({ label }: { label?: string }) {
  const t = usePreferences().messages.panel;
  const [contact, setContact] = useState<Contact | null>(null);

  useEffect(() => {
    let active = true;
    void api<Contact>('/support/contact').then((res) => {
      if (active) setContact(res.ok ? res.data : { phone: null, whatsapp: null });
    });
    return () => {
      active = false;
    };
  }, []);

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
