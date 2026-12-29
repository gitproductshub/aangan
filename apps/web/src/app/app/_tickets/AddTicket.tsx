'use client';

import { isEmail, isFullName, isIndianMobile, isTicketText, LIMITS, TICKET_CATEGORIES, TICKET_PRIORITIES, type TicketCategory, type TicketPriority } from '@aangan/validation';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button } from '../../../components/Button';
import { Chip, ChipGroup } from '../../../components/Chip';
import { EmailField } from '../../../components/EmailField';
import { OptionGroup } from '../../../components/OptionGroup';
import { PhoneField } from '../../../components/PhoneField';
import { useMessages } from '../../../components/PreferencesProvider';
import { TextArea } from '../../../components/TextArea';
import { TextField } from '../../../components/TextField';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { initials, SECTION_ICON } from '../../../lib/panel-nav';
import { endUnfinished } from '../../../lib/unfinished';
import { NameCell } from '../_admin/ControlTable';
import { DialogFrame } from '../_admin/DialogFrame';
import support from '../_support/Support.module.css';
import { ticketError, type TicketMember } from './ticket-types';
import styles from './Tickets.module.css';

const HOW = ['CALL', 'WHATSAPP', 'EMAIL'] as const;
type How = (typeof HOW)[number];

/** Somebody called, wrote on WhatsApp or by email: written down by hand, so that it stands in the same inbox (P7 "Ek inbox"). */
export function AddTicket({ onClose }: { onClose: () => void }) {
  const { tickets: t, support: s, panel } = useMessages();
  const router = useRouter();
  const toast = useToast();
  const [how, setHow] = useState<How>('CALL');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState<TicketCategory | null>(null);
  const [priority, setPriority] = useState<TicketPriority>('NORMAL');
  const [words, setWords] = useState('');
  const [solved, setSolved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Whose number or email that is; undefined = not looked up yet. */
  const [found, setFound] = useState<{ of: string; member: TicketMember | null } | null>(null);
  const byEmail = how === 'EMAIL';
  const of = byEmail ? (isEmail(email.trim()) ? `email=${encodeURIComponent(email.trim())}` : '') : isIndianMobile(phone) ? `phone=${phone}` : '';
  useEffect(() => {
    if (!of) return;
    let here = true;
    const id = window.setTimeout(() => void api<{ member: TicketMember | null }>(`/tickets/person?${of}`).then((res) => here && res.ok && setFound({ of, member: res.data.member })), 300);
    return () => {
      here = false;
      window.clearTimeout(id);
    };
  }, [of]);
  const known = of !== '' && found?.of === of ? found.member : undefined;
  const ready = category !== null && isTicketText(words) && known !== undefined && (known !== null || isFullName(name.trim()));

  const save = async () => {
    setBusy(true);
    setError(null);
    const res = await api<{ id: string; number: number }>('/tickets', {
      method: 'POST',
      body: { source: how, category, priority, words: words.trim(), ...(byEmail ? { email: email.trim() } : { phone }), ...(known === null && { name: name.trim() }), ...(solved && { solved }) },
    });
    if (!res.ok) {
      setBusy(false);
      return setError(ticketError(t, res.error.code));
    }
    await endUnfinished();
    onClose();
    toast(fill(t.made, { n: res.data.number }));
    router.push(`/app/tickets/${res.data.id}`);
  };
  return (
    <DialogFrame title={t.addTitle} icon={SECTION_ICON.tickets} busy={busy} error={error} onClose={onClose}>
      <div className={styles.form}>
        <div>
          <p className={support.label}>{t.how}</p>
          <OptionGroup label={t.how} options={HOW.map((h) => ({ value: h, label: t.sources[h] }))} value={how} onChange={setHow} />
        </div>
        {byEmail ? <EmailField label={t.emailOf} star value={email} autoComplete="off" disabled={busy} onChange={setEmail} /> : <PhoneField label={t.phoneOf} star value={phone} autoComplete="off" disabled={busy} onChange={setPhone} />}
        <div aria-live="polite" className={known === undefined ? styles.hide : undefined}>
          {known ? (
            <div className={styles.found}>
              <NameCell mark={initials(known.name)} name={known.name} sub={[panel.role[known.role], known.city].filter(Boolean).join(', ')} />
            </div>
          ) : known === null ? (
            <TextField label={t.name} star help={t.notFound} value={name} maxLength={LIMITS.fullName} autoComplete="off" disabled={busy} onChange={(e) => setName(e.target.value)} />
          ) : null}
        </div>
        <div>
          <p className={support.label}>{s.about}</p>
          <ChipGroup label={s.about}>
            {TICKET_CATEGORIES.map((c) => (
              <Chip key={c} selected={category === c} disabled={busy} onClick={() => setCategory(c)}>
                {s.kinds[c]}
              </Chip>
            ))}
          </ChipGroup>
        </div>
        <TextArea label={t.words} placeholder={t.wordsPh} rows={3} style={{ minHeight: 88 }} value={words} maxLength={LIMITS.ticketWords} autoComplete="off" disabled={busy} onChange={(e) => setWords(e.target.value)} />
        <div>
          <p className={support.label}>{t.priority}</p>
          <ChipGroup label={t.priority}>
            {TICKET_PRIORITIES.map((p) => (
              <Chip key={p} selected={priority === p} disabled={busy} onClick={() => setPriority(p)}>
                {t.priorities[p]}
              </Chip>
            ))}
            <Chip selected={solved} disabled={busy} onClick={() => setSolved(!solved)}>
              {t.solvedNow}
            </Chip>
          </ChipGroup>
        </div>
        <Button fullWidth disabled={!ready || busy} aria-busy={busy} onClick={() => void save()}>
          {t.save}
        </Button>
        {known ? <p className={support.hint}>{t.addSub}</p> : null}
      </div>
    </DialogFrame>
  );
}
