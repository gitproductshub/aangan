'use client';

import { CONTACT_KINDS, type ContactKind, isContactName, isContactPhone, LIMITS } from '@aangan/validation';
import { useState } from 'react';
import { Button } from '../../../components/Button';
import { OptionGroup } from '../../../components/OptionGroup';
import { PhoneField } from '../../../components/PhoneField';
import { usePreferences } from '../../../components/PreferencesProvider';
import { TextField } from '../../../components/TextField';
import { api } from '../../../lib/api';
import { DialogFrame } from '../_admin/DialogFrame';
import enquiry from '../_enquiry/Enquiry.module.css';
import { type ContactLine, diaryWrong } from './diary-types';

/** Write a contact down, or change one: a name is enough. */
export function ContactDialog({ contact, kind: first = 'CLIENT', onClose, onDone }: { contact?: ContactLine; kind?: ContactKind; onClose: () => void; onDone: (id: string, known: boolean) => void }) {
  const { messages } = usePreferences();
  const t = messages.diary;
  const [kind, setKind] = useState<ContactKind>(contact?.kind ?? first);
  const [name, setName] = useState(contact?.name ?? '');
  const [phone, setPhone] = useState(contact?.phone ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const same = contact !== undefined && kind === contact.kind && name === contact.name && phone === (contact.phone ?? '');
  const save = async () => {
    setBusy(true);
    setError(null);
    const res = await api<{ id: string; known: boolean }>(contact ? `/broker/diary/contacts/${contact.id}` : '/broker/diary/contacts', { method: 'POST', body: { kind, name, phone: phone || null } });
    if (res.ok) return contact ? onDone(contact.id, false) : onDone(res.data.id, res.data.known);
    setBusy(false);
    setError(diaryWrong(res.error.code, t.wrong));
  };
  return (
    <DialogFrame title={contact ? t.contactChange : t.contactAdd} busy={busy} error={error} onClose={onClose}>
      <TextField label={messages.book.name} value={name} maxLength={LIMITS.fullName} autoComplete="off" onChange={(e) => setName(e.target.value)} />
      <PhoneField label={messages.book.phone} value={phone} autoComplete="off" onChange={setPhone} />
      <p className={enquiry.askName}>{t.kind}</p>
      <div className={enquiry.how}>
        <OptionGroup label={t.kind} options={CONTACT_KINDS.map((k) => ({ value: k, label: t.kinds[k] }))} value={kind} onChange={(next: ContactKind) => setKind(next)} />
      </div>
      <Button fullWidth disabled={busy || same || !isContactName(name) || (phone !== '' && !isContactPhone(phone))} aria-busy={busy} onClick={() => void save()}>
        {t.save}
      </Button>
    </DialogFrame>
  );
}
