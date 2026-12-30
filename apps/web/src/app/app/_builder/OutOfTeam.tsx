'use client';

import type { TeamRole } from '@aangan/validation';
import { useCallback, useState } from 'react';
import { Button } from '../../../components/Button';
import { OneLine } from '../../../components/OneLine';
import { useMessages } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { useRefresh } from '../_admin/useRefresh';
import { ContactActions } from '../ContactActions';
import { HelpLink, LOCK, StateFrame } from '../StateScreen';
import styles from './Team.module.css';
import { teamFail } from './team-types';

interface Offer {
  id: string;
  company: string | null;
  role: TeamRole;
}

/** Somebody who came as one of a team and is in none now, or whose company cannot work now (Phase 6.4): nothing of it is open; a new invite is answered here. */
export function OutOfTeam() {
  const messages = useMessages();
  const t = messages.myTeam;
  const [offers, setOffers] = useState<Offer[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    const res = await api<Offer[]>('/builder/team/offers');
    if (res.ok) setOffers(res.data);
  }, []);
  useRefresh(load);
  const join = async ({ id }: Offer) => {
    setBusy(true);
    setError(null);
    const res = await api(`/builder/team/offers/${id}/join`, { method: 'POST', body: {} });
    setBusy(false);
    if (res.ok) return void window.dispatchEvent(new Event('aangan:profile'));
    setError(teamFail(res.error.code, messages));
    void load();
  };
  return (
    <StateFrame icon={LOCK} title={offers.length ? t.invited : t.outTitle} sub={offers.length ? t.invitedSub : t.outSub}>
      {offers.length ? (
        <ul className={styles.offers}>
          {offers.map((o) => (
            <li key={o.id} className={styles.offer}>
              <b>{o.company}</b>
              <span className={styles.quiet}>{fill(t.asRole, { r: t.roles[o.role] })}</span>
              <Button fullWidth disabled={busy} aria-busy={busy} onClick={() => void join(o)}>
                {t.join}
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <>
          <ContactActions />
          <HelpLink />
        </>
      )}
      {error ? <OneLine>{error}</OneLine> : null}
    </StateFrame>
  );
}
