'use client';

import { useCallback, useEffect, useState } from 'react';
import { cleanInviteInput, isInviteCode, type RegisterRole, REGISTER_ROLES } from '@aangan/validation';
import { usePreferences } from '../../components/PreferencesProvider';
import { fill } from '../../i18n/config';
import type { Messages } from '../../i18n/messages';
import { api } from '../../lib/api';
import styles from './Invite.module.css';

/** What a demo invite gives (POST /auth/invite). */
export interface InviteOffer {
  code: string;
  role: RegisterRole;
  days: number;
}

/** Asks what this code gives; the error code when it does not work. */
export async function askInvite(code: string): Promise<InviteOffer | { error: string }> {
  const res = await api<{ role: string; days: number }>('/auth/invite', { method: 'POST', body: { code } });
  if (!res.ok) return { error: res.error.code ?? '' };
  const role = REGISTER_ROLES.find((r) => r === res.data.role.toLowerCase());
  return role ? { code, role, days: res.data.days } : { error: '' };
}

export const inviteRole = (m: Messages, role: RegisterRole) => m.register.roles[REGISTER_ROLES.indexOf(role)]?.[0] ?? '';
export const daysOf = (n: number, locale: string) => new Intl.NumberFormat(locale, { style: 'unit', unit: 'day', unitDisplay: 'long' }).format(n);

/** Registration: the invite in the address (/register?invite=...), when it works. */
export function useInvite(): { offer: InviteOffer | null; forget: () => void } {
  const [offer, setOffer] = useState<InviteOffer | null>(null);
  useEffect(() => {
    const code = cleanInviteInput(new URL(window.location.href).searchParams.get('invite'));
    if (!isInviteCode(code)) return;
    let active = true;
    void askInvite(code).then((found) => active && !('error' in found) && setOffer(found));
    return () => {
      active = false;
    };
  }, []);
  return { offer, forget: useCallback(() => setOffer(null), []) };
}

/** Only for somebody with an invite: what it gives, or that it is for another role than the one chosen. */
export function InviteStrip({ offer, role }: { offer: InviteOffer; role: RegisterRole | null }) {
  const { messages, locale } = usePreferences();
  const t = messages.invite;
  const other = role !== null && role !== offer.role;
  const values = { r: inviteRole(messages, offer.role), d: daysOf(offer.days, locale) };
  return (
    <p className={`${styles.strip} ${other ? styles.other : ''}`} role="status">
      {fill(other ? t.otherRole : t.gives, values)}
    </p>
  );
}
