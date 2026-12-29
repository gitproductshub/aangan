'use client';

import { isEmail, isIndianMobile } from '@aangan/validation';
import { useEffect, useState } from 'react';
import { EmailField } from '../../../components/EmailField';
import { OptionGroup } from '../../../components/OptionGroup';
import { PhoneField } from '../../../components/PhoneField';
import { useMessages } from '../../../components/PreferencesProvider';
import { api } from '../../../lib/api';
import { initials } from '../../../lib/panel-nav';
import { NameCell } from '../_admin/ControlTable';
import type { TicketMember } from '../_tickets/ticket-types';
import styles from '../_tickets/Tickets.module.css';
import { complaintError } from './complaint-types';

const BY = ['phone', 'email'] as const;
export interface Whom {
  phone?: string;
  email?: string;
}

/** Whom a complaint is about: his whole phone or email, as somebody says it on the phone; the name comes by itself. `onFound`: undefined = nobody yet. */
export function WhomFields({ busy, onFound }: { busy: boolean; onFound: (whom: Whom | undefined) => void }) {
  const { complaints: t, panel, admin } = useMessages();
  const [by, setBy] = useState<(typeof BY)[number]>('phone');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [found, setFound] = useState<{ of: string; member: TicketMember | null } | null>(null);
  const value = by === 'phone' ? (isIndianMobile(phone) ? phone : '') : isEmail(email.trim()) ? email.trim() : '';
  const of = value && `${by}=${encodeURIComponent(value)}`;
  useEffect(() => {
    onFound(undefined);
    if (!of) return;
    let here = true;
    const id = window.setTimeout(
      () =>
        void api<{ member: TicketMember | null }>(`/tickets/person?${of}`).then((res) => {
          if (!here || !res.ok) return;
          setFound({ of, member: res.data.member });
          if (res.data.member) onFound(by === 'phone' ? { phone: value } : { email: value });
        }),
      300,
    );
    return () => {
      here = false;
      window.clearTimeout(id);
    };
  }, [of, by, value, onFound]);
  const known = of !== '' && found?.of === of ? found.member : undefined;
  return (
    <>
      <OptionGroup label={t.find} options={BY.map((v) => ({ value: v, label: admin[v] }))} value={by} onChange={setBy} />
      {by === 'phone' ? <PhoneField label={t.phoneOf} value={phone} autoComplete="off" disabled={busy} onChange={setPhone} /> : <EmailField label={t.emailOf} value={email} autoComplete="off" disabled={busy} onChange={setEmail} />}
      <div aria-live="polite" className={known === undefined ? styles.hide : undefined}>
        {known ? (
          <div className={styles.found}>
            <NameCell mark={initials(known.name)} name={known.name} sub={[panel.role[known.role], known.city].filter(Boolean).join(', ')} />
          </div>
        ) : known === null ? (
          <p>{complaintError(t, 'COMPLAINT_NOBODY')}</p>
        ) : null}
      </div>
    </>
  );
}
