'use client';

import { listingSteps, type ListingPurpose } from '@aangan/validation';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { EmptyState } from '../../../components/EmptyState';
import { LoadFailed } from '../../../components/LoadFailed';
import { OneLine } from '../../../components/OneLine';
import { useMessages } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { api } from '../../../lib/api';
import guide from '../_customer/Guide.module.css';
import { ForWho } from '../_property/ForWho';
import { failText } from '../_property/property-errors';
import { Preview } from '../_property/Preview';
import type { Entry } from '../_property/property-types';
import { TypeCards } from '../_property/TypeCards';
import { WizardFrame } from '../_property/WizardFrame';
import type { CareMemberFull } from './care-types';

/** A member on the phone who cannot do it himself (P7 "Mere liye listing daalo"; Phase 9.7): the first tap makes a draft that is his. */
export function AddFor({ id }: { id: string }) {
  const messages = useMessages();
  const router = useRouter();
  const [member, setMember] = useState<CareMemberFull | null>(null);
  const [types, setTypes] = useState<Entry[] | null>(null);
  const [failed, setFailed] = useState<'gone' | 'load' | null>(null);
  const [purpose, setPurpose] = useState<ListingPurpose>('SELL');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    const [who, kinds] = await Promise.all([api<CareMemberFull>(`/care/members/${encodeURIComponent(id)}`), api<Entry[]>('/lists/PROPERTY')]);
    setFailed(!who.ok && [400, 404].includes(who.status) ? 'gone' : who.ok && kinds.ok ? null : 'load');
    if (who.ok) setMember(who.data);
    if (kinds.ok) setTypes(kinds.data);
  }, [id]);
  useEffect(() => void load(), [load]);
  if (failed === 'gone') return <EmptyState title={messages.admin.notFound} />;
  if (failed) return <LoadFailed onRetry={() => void load()} />;
  if (!member) return <SkeletonList rows={4} label={messages.common.loading} />;
  const start = async (type: Entry) => {
    setBusy(true);
    setError(null);
    const res = await api<{ id: string }>('/help-listings', { method: 'POST', body: { memberId: id, purpose, typeId: type.id } });
    if (res.ok) return router.replace(`/app/listings/${res.data.id}/edit`);
    setBusy(false);
    setError(res.error.code === 'ACCOUNT_NOT_ACTIVE' ? messages.listingHelp.notOpen : failText(res.error.code, messages));
  };
  return (
    <WizardFrame
      kind={{ form: null, purpose }}
      step="type"
      steps={listingSteps({ form: 'FLAT', purpose, byBroker: false })}
      close={messages.common.cancel}
      busy={busy}
      onClose={() => router.push(`/app/members/${id}`)}
      who={<ForWho name={member.fullName} />}
      aside={<Preview listing={null} />}
      error={error ? <OneLine className={guide.failed}>{error}</OneLine> : null}
    >
      <TypeCards purpose={purpose} onPurpose={setPurpose} types={types} value={null} role={member.role} busy={busy} onPick={(type) => void start(type)} />
    </WizardFrame>
  );
}
