'use client';

import { useCallback, useLayoutEffect, useState } from 'react';
import { cleanInviteInput, isInviteCode, type RegisterRole, REGISTER_ROLES, type TeamRole } from '@aangan/validation';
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
  /** Into the team of a builder's company (Phase 6.4): no demo of its own. */
  team?: { company: string | null; role: TeamRole };
}

/** Asks what this code gives; the error code when it does not work. */
export async function askInvite(code: string): Promise<InviteOffer | { error: string }> {
  const res = await api<{ role: string } & Pick<InviteOffer, 'days' | 'team'>>('/auth/invite', { method: 'POST', body: { code } });
  if (!res.ok) return { error: res.error.code ?? '' };
  const role = REGISTER_ROLES.find((r) => r === res.data.role.toLowerCase());
  return role ? { code, role, days: res.data.days, team: res.data.team } : { error: '' };
}

const inviteRole = (m: Messages, role: RegisterRole) => m.register.roles[REGISTER_ROLES.indexOf(role)]?.[0] ?? '';
const daysOf = (n: number, locale: string) => new Intl.NumberFormat(locale, { style: 'unit', unit: 'day', unitDisplay: 'long' }).format(n);

/** "Your invite: Vendor, 15 days free demo", or whose team it is. */
export function offerText(m: Messages, { role, days, team }: InviteOffer, locale: string): string {
  if (!team) return fill(m.invite.gives, { r: inviteRole(m, role), d: daysOf(days, locale) });
  return fill(team.company ? m.invite.team : m.invite.teamAlone, { c: team.company ?? '', r: m.invite.teamRoles[team.role] });
}

/** Registration: the invite in the address (/register?invite=...), when it works. `asking` = its answer is on the way. */
export function useInvite(): { offer: InviteOffer | null; asking: boolean; forget: () => void } {
  const [offer, setOffer] = useState<InviteOffer | null>(null);
  const [asking, setAsking] = useState(false);
  // Before the first paint: somebody with an invite never sees the other roles for a moment.
  useLayoutEffect(() => {
    const code = cleanInviteInput(new URL(window.location.href).searchParams.get('invite'));
    if (!isInviteCode(code)) return;
    let active = true;
    setAsking(true);
    void askInvite(code).then((found) => {
      if (!active) return;
      if (!('error' in found)) setOffer(found);
      setAsking(false);
    });
    return () => {
      active = false;
    };
  }, []);
  return { offer, asking, forget: useCallback(() => setOffer(null), []) };
}

/** Only for somebody with an invite: what it gives. */
export function InviteStrip({ offer }: { offer: InviteOffer }) {
  const { messages, locale } = usePreferences();
  return (
    <p className={styles.strip} role="status">
      {offerText(messages, offer, locale)}
    </p>
  );
}
