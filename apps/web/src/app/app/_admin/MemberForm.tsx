'use client';

import { isCity, isEmail, isFullName, isIndianMobile, LIMITS } from '@aangan/validation';
import { useState } from 'react';
import { EmailField } from '../../../components/EmailField';
import { PhoneField } from '../../../components/PhoneField';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SelectBox } from '../../../components/SelectBox';
import { TextField } from '../../../components/TextField';
import { useToast } from '../../../components/Toast';
import { api } from '../../../lib/api';
import support from '../_support/Support.module.css';
import { Choices } from './Choices';
import { MEMBER_ROLES, type MemberDetail, type MemberRole } from './member-types';
import { ReasonDialog } from './ReasonDialog';
import styles from './Control.module.css';

interface Facts {
  fullName: string;
  /** 10 digits after +91. */
  phone: string;
  email: string;
  city: string;
}
const complete = (f: Facts) => isFullName(f.fullName) && isIndianMobile(f.phone) && isEmail(f.email) && isCity(f.city);

/** Name, phone, email and city of a member, with the rules of the registration. */
function FactFields({ facts, onChange }: { facts: Facts; onChange: (next: Facts) => void }) {
  const t = usePreferences().messages.settings;
  const [touched, setTouched] = useState<{ name?: boolean; city?: boolean }>({});
  const set = (part: Partial<Facts>) => onChange({ ...facts, ...part });
  return (
    <>
      <TextField
        label={t.name}
        value={facts.fullName}
        maxLength={LIMITS.fullName}
        autoComplete="off"
        onChange={(e) => set({ fullName: e.target.value })}
        onBlur={() => setTouched((v) => ({ ...v, name: true }))}
        error={touched.name && facts.fullName !== '' && !isFullName(facts.fullName) ? t.nameHint : undefined}
      />
      <PhoneField value={facts.phone} autoComplete="off" onChange={(phone) => set({ phone })} />
      <EmailField label={t.email} value={facts.email} autoComplete="off" onChange={(email) => set({ email })} />
      <TextField
        label={t.city}
        value={facts.city}
        maxLength={LIMITS.city}
        autoComplete="off"
        onChange={(e) => set({ city: e.target.value })}
        onBlur={() => setTouched((v) => ({ ...v, city: true }))}
        error={touched.city && facts.city !== '' && !isCity(facts.city) ? t.cityHint : undefined}
      />
    </>
  );
}

/** "+ Add member" (owner, 30/12/2026; Phase 10.7): the member proves the email and agrees to the Terms himself, at his first login. */
export function AddMember({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { messages } = usePreferences();
  const { memberControl: t, admin, panel } = messages;
  const toast = useToast();
  const [role, setRole] = useState<MemberRole | null>(null);
  const [as, setAs] = useState<'demo' | 'active' | null>(null);
  const [facts, setFacts] = useState<Facts>({ fullName: '', phone: '', email: '', city: '' });
  // A customer has no demo.
  const starts = role === 'CUSTOMER' ? 'active' : as;
  return (
    <ReasonDialog
      title={t.add}
      sub={t.addSub}
      button={t.add}
      noReason
      blocked={role === null || starts === null || !complete(facts)}
      send={() => api<{ id: string; mailed: boolean }>('/admin/members', { method: 'POST', body: { role, as: starts, ...facts } })}
      onClose={onClose}
      onDone={({ mailed }) => {
        toast({ name: facts.fullName, text: mailed ? t.added : t.addedNoMail });
        onDone();
      }}
    >
      <div>
        <p className={support.label}>{admin.role}</p>
        <SelectBox
          className={styles.rolePick}
          label={admin.role}
          text={role ? panel.role[role] : messages.staff.pickRole}
          value={role ?? ''}
          options={[...(role ? [] : [{ value: '', label: messages.staff.pickRole }]), ...MEMBER_ROLES.map((r) => ({ value: r, label: panel.role[r] }))]}
          onChange={(value) => setRole(MEMBER_ROLES.find((r) => r === value) ?? null)}
        />
      </div>
      <FactFields facts={facts} onChange={setFacts} />
      {role && role !== 'CUSTOMER' ? (
        <div>
          <p className={support.label}>{t.as}</p>
          <Choices
            label={t.as}
            value={as}
            options={[
              { value: 'demo', title: t.demo[0] ?? '', sub: t.demo[1] ?? '' },
              { value: 'active', title: t.active[0] ?? '', sub: t.active[1] ?? '' },
            ]}
            onChange={setAs}
          />
        </div>
      ) : null}
    </ReasonDialog>
  );
}

/** Super Admin puts the details of a member right. */
export function EditMember({ member, onClose, onDone }: { member: MemberDetail; onClose: () => void; onDone: () => void }) {
  const { messages } = usePreferences();
  const t = messages.memberControl;
  const toast = useToast();
  const [was] = useState<Facts>(() => ({ fullName: member.fullName, phone: (member.phone ?? '').replace('+91', ''), email: member.email, city: member.city ?? '' }));
  const [facts, setFacts] = useState(was);
  const changed = (Object.keys(was) as (keyof Facts)[]).some((k) => facts[k].trim() !== was[k]);
  return (
    <ReasonDialog
      title={t.edit}
      sub={t.editSub}
      button={messages.demo.changeDo}
      blocked={!changed || !complete(facts)}
      send={(reason) => api(`/admin/members/${member.id}/edit`, { method: 'POST', body: { ...facts, reason } })}
      onClose={onClose}
      onDone={() => {
        toast({ name: facts.fullName, text: t.edited });
        onDone();
      }}
    >
      <FactFields facts={facts} onChange={setFacts} />
    </ReasonDialog>
  );
}
