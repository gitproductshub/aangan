'use client';

import { usePreferences } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { SureCard } from './SureCard';

/** The helper is ready: the owner reads it and says yes (V4-2 "pushti"). */
export function SendToOwner({ id, owner, onDone, onClose }: { id: string; owner: string; onDone: () => Promise<void>; onClose: () => void }) {
  const { messages } = usePreferences();
  const { sure, done } = messages.agreement;
  const toast = useToast();
  return (
    <SureCard
      title={fill(sure.toOwner, { n: owner })}
      sub={fill(sure.toOwnerSub, { n: owner })}
      terms={null}
      boxes={[sure.wrote, sure.noMoney]}
      button={sure.give}
      send={async (ticks) => {
        const res = await api(`/my-listings/${id}/to-owner`, { method: 'POST', body: { ticks } });
        if (!res.ok) return res.error.code ?? 'FAIL';
        toast(done.given);
        await onDone();
        return null;
      }}
      onClose={onClose}
    />
  );
}
