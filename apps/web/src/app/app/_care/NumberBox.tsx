'use client';

import { useState } from 'react';
import { useMessages } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import { api } from '../../../lib/api';
import control from '../_admin/ControlTable.module.css';
import { PhoneLinks } from '../_enquiry/ContactLinks';
import { useMember } from '../member-context';
import styles from './Care.module.css';

/** The number of a member, for the team: staff see it short, and in full after a tap that is written down (rule 9 of Part 9). Super Admin always in full. */
export function NumberBox({ path, phone, words, onUse }: { /** Gives the full one. */ path: string; phone: string | null; /** Already written in WhatsApp. */ words: string; onUse?: () => void }) {
  const { admin, staffPanel } = useMessages();
  const toast = useToast();
  const staff = useMember().role === 'STAFF';
  const [got, setGot] = useState<string | null>(null);
  const full = staff ? got : phone;
  const show = async () => {
    const res = await api<{ phone: string | null }>(path, { method: 'POST' });
    if (res.ok) setGot(res.data.phone);
    else toast(admin.changed);
  };
  if (full) return <PhoneLinks phone={full.replace(/ /g, '')} words={words} onUse={onUse} />;
  if (!phone) return null;
  return (
    <div className={styles.hidden}>
      <b>{phone}</b>
      <button type="button" className={control.showNumber} onClick={() => void show()}>
        {staffPanel.showNumber}
      </button>
      <p>{staffPanel.showNote}</p>
    </div>
  );
}
