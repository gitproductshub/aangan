'use client';

import { useState } from 'react';
import { Icon } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { FACE } from '../../../lib/page-icons';
import { useMember } from '../member-context';
import { AskCard } from './AskCard';
import { BIN } from './DeleteDraft';
import { failText } from './property-errors';
import styles from './Property.module.css';

/** May the page of a member be opened? */
export function useSeesMembers(): boolean {
  const { role, rights } = useMember();
  return role === 'SUPER_ADMIN' || (role === 'STAFF' && rights?.includes('members.view') === true);
}

/** Over every step while Aangan writes a property for a member: whose it will be; with `id` also the way to throw the draft away. */
export function ForWho({ id, name, onGone }: { id?: string; name: string; onGone?: () => void }) {
  const { messages } = usePreferences();
  const t = messages.property;
  const toast = useToast();
  const [asking, setAsking] = useState(false);
  return (
    <div className={styles.forWho}>
      <Icon path={FACE} size={18} strokeWidth={1.9} />
      <span>
        <b>{fill(messages.listingHelp.forWho, { name })}</b>
        {messages.listingHelp.forSub}
      </span>
      {id ? (
        <button type="button" className={styles.binButton} aria-label={t.remove} aria-haspopup="dialog" onClick={() => setAsking(true)}>
          <Icon path={BIN} size={19} strokeWidth={1.9} />
        </button>
      ) : null}
      {asking ? (
        <AskCard
          danger
          {...t.draftAsk}
          button={t.remove}
          yes={async () => {
            const res = await api(`/help-listings/${id}/remove`, { method: 'POST', body: {} });
            if (!res.ok && res.error.code !== 'LISTING_GONE') return failText(res.error.code, messages);
            toast(t.removed);
            onGone?.();
            return null;
          }}
          onClose={() => setAsking(false)}
        />
      ) : null}
    </div>
  );
}
