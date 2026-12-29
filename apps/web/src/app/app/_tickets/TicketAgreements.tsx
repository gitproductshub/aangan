'use client';

import { isTicketText, LIMITS } from '@aangan/validation';
import Link from 'next/link';
import { useState } from 'react';
import { Button } from '../../../components/Button';
import { Badge } from '../../../components/Chip';
import { useMessages } from '../../../components/PreferencesProvider';
import { TextArea } from '../../../components/TextArea';
import { TextField } from '../../../components/TextField';
import { useToast } from '../../../components/Toast';
import { api } from '../../../lib/api';
import { PAPER } from '../../../lib/page-icons';
import { DialogFrame } from '../_admin/DialogFrame';
import { useMember } from '../member-context';
import property from '../_property/Property.module.css';
import support from '../_support/Support.module.css';
import { type Step, useStep } from './TicketSteps';
import { type TeamTicket, ticketError } from './ticket-types';
import styles from './Tickets.module.css';

/** Staff need the record of an agreement in a dispute (V4-6): its number and why; the ticket goes to Super Admin with it. */
export function AskAgreement({ id, onClose, onDone }: Step) {
  const { ticketAgreement: t } = useMessages();
  const [number, setNumber] = useState('');
  const [words, setWords] = useState('');
  const { busy, error, go } = useStep(t.asked, onClose);
  return (
    <DialogFrame title={t.ask} icon={PAPER} busy={busy} error={error} onClose={onClose}>
      <div className={styles.form}>
        {/* "AG-00012" stands on the paper; the digits are enough. */}
        <TextField label={t.number} placeholder="AG-00012" value={number} inputMode="numeric" maxLength={12} autoComplete="off" disabled={busy} onChange={(e) => setNumber(e.target.value.replace(/\D/g, '').slice(0, 9))} />
        <TextArea label={t.why} rows={3} style={{ minHeight: 88 }} value={words} maxLength={LIMITS.ticketWords} autoComplete="off" disabled={busy} onChange={(e) => setWords(e.target.value)} />
        <Button fullWidth disabled={Number(number) < 1 || !isTicketText(words) || busy} aria-busy={busy} onClick={() => void go(`/tickets/${id}/agreements`, { number: Number(number), words: words.trim() }, onDone)}>
          {t.send}
        </Button>
        <p className={support.hint}>{t.sub}</p>
      </div>
    </DialogFrame>
  );
}

/** The agreements of this dispute: Super Admin says yes or no for each one; after the yes staff read it from here. */
export function TicketAgreements({ ticket, onDone }: { ticket: TeamTicket; onDone: () => Promise<void> }) {
  const { ticketAgreement: t, tickets } = useMessages();
  const boss = useMember().role === 'SUPER_ADMIN';
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  if (ticket.agreements.length === 0) return null;
  const closed = ticket.status === 'CLOSED';
  const answer = async (ask: string, allow: boolean) => {
    setBusy(true);
    const res = await api(`/tickets/${ticket.id}/agreements/${ask}/answer`, { method: 'POST', body: { allow } });
    await onDone();
    setBusy(false);
    toast(res.ok ? (allow ? t.allowed : t.refused) : ticketError(tickets, res.error.code));
  };
  return (
    <section className={`${property.card} ${property.part}`} aria-label={t.title} aria-busy={busy}>
      <h2 className={property.partTitle}>{t.title}</h2>
      {ticket.agreements.map((a) => (
        <div key={a.id} className={styles.agreement}>
          <div className={support.head}>
            <b>{a.number}</b>
            <Badge tone={a.allowed === null ? 'warn' : a.allowed ? 'ok' : 'off'}>{a.allowed === null ? t.waits : a.allowed ? t.yes : t.no}</Badge>
          </div>
          {boss && a.allowed === null && !closed ? <p className={support.hint}>{t.may}</p> : null}
          {boss && a.agreementId ? (
            <Link href={`/app/agreements/${a.agreementId}`} prefetch={false} className={`${property.act} ${styles.open}`}>
              {t.record}
            </Link>
          ) : !boss && a.allowed && !closed ? (
            <Link href={`/app/tickets/${ticket.id}/${a.id}`} prefetch={false} className={`${property.act} ${styles.open}`}>
              {t.open}
            </Link>
          ) : null}
          {boss && a.allowed === null && !closed ? (
            <div className={styles.answers}>
              <button type="button" className={property.act} disabled={busy} onClick={() => void answer(a.id, false)}>
                {t.refuse}
              </button>
              <button type="button" className={`${property.act} ${property.first}`} disabled={busy} onClick={() => void answer(a.id, true)}>
                {t.allow}
              </button>
            </div>
          ) : null}
        </div>
      ))}
    </section>
  );
}
