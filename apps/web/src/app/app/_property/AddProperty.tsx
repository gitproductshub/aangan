'use client';

import { type CustomerKind, listingSteps, type ListingPurpose, type PropertyForm } from '@aangan/validation';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { LoadFailed } from '../../../components/LoadFailed';
import { OneLine } from '../../../components/OneLine';
import { useMessages } from '../../../components/PreferencesProvider';
import { api } from '../../../lib/api';
import type { CustomerStart } from '../_customer/customer-types';
import guide from '../_customer/Guide.module.css';
import { useMember } from '../member-context';
import { PlacesFull } from './Drafts';
import { Preview } from './Preview';
import { failText } from './property-errors';
import { type Entry, isFull } from './property-types';
import { useMySummary } from './StillThere';
import { TypeCards } from './TypeCards';
import { WizardFrame } from './WizardFrame';

/** A farmer sees farm land first, somebody with a factory the sheds (P5 Kisan Mode, Industry). */
const FIRST: Partial<Record<CustomerKind, PropertyForm[]>> = { FARMER: ['FARM', 'LAND'], INDUSTRY: ['FACTORY', 'ESTATE'] };
function mineFirst(types: Entry[], kinds: CustomerKind[]): Entry[] {
  const first = kinds.flatMap((k) => FIRST[k] ?? []);
  const place = (type: Entry) => (type.form && first.includes(type.form) ? first.indexOf(type.form) : first.length);
  return [...types].sort((a, b) => place(a) - place(b));
}

/** "Add my property": the first tap makes the draft; from there on nothing can be lost. */
export function AddProperty({ rent }: { rent: boolean }) {
  const messages = useMessages();
  const router = useRouter();
  const { role, house } = useMember();
  const may = role === 'CUSTOMER' || role === 'BROKER' || role === 'DEVELOPER';
  const { summary } = useMySummary(may);
  const [types, setTypes] = useState<Entry[] | null>(null);
  const [purpose, setPurpose] = useState<ListingPurpose>(rent && role !== 'DEVELOPER' ? 'RENT' : 'SELL');
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    const [res, me] = await Promise.all([api<Entry[]>('/lists/PROPERTY'), role === 'CUSTOMER' ? api<CustomerStart>('/customer/start') : null]);
    setFailed(!res.ok);
    if (res.ok) setTypes(mineFirst(res.data, me?.ok ? me.data.kinds : []));
  }, [role]);
  useEffect(() => {
    // The other roles add property in their own Parts.
    if (may) void load();
    else router.replace('/app/listings');
  }, [may, load, router]);
  if (!may) return null;
  if (failed && !types) return <LoadFailed onRetry={() => void load()} />;

  const start = async (type: Entry) => {
    setBusy(true);
    setError(null);
    const res = await api<{ id: string }>('/my-listings', { method: 'POST', body: { purpose, typeId: type.id } });
    if (res.ok) return router.replace(`/app/listings/${res.data.id}/edit`);
    setBusy(false);
    setError(failText(res.error.code, messages));
  };
  return (
    <WizardFrame kind={{ form: null, purpose }} step="type" steps={listingSteps({ form: 'FLAT', purpose, byBroker: role === 'BROKER' && !house })} close={messages.common.cancel} busy={busy} onClose={() => router.push('/app/listings')} aside={<Preview listing={null} />} notes={isFull(summary) ? <PlacesFull most={summary.most} /> : null} error={error ? <OneLine className={guide.failed}>{error}</OneLine> : null}>
      <TypeCards purpose={purpose} onPurpose={setPurpose} types={types} value={null} busy={busy} onPick={(type) => void start(type)} />
    </WizardFrame>
  );
}
