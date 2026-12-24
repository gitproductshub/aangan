'use client';

import { listingSteps } from '@aangan/validation';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { LoadFailed } from '../../../components/LoadFailed';
import { OneLine } from '../../../components/OneLine';
import { useMessages } from '../../../components/PreferencesProvider';
import { api } from '../../../lib/api';
import guide from '../_customer/Guide.module.css';
import { useMember } from '../member-context';
import { Preview } from './Preview';
import { failText } from './property-errors';
import type { Entry } from './property-types';
import { TypeCards } from './TypeCards';
import { WizardFrame } from './WizardFrame';

/** "Add my property": the first tap makes the draft; from there on nothing can be lost. */
export function AddProperty() {
  const messages = useMessages();
  const router = useRouter();
  const customer = useMember().role === 'CUSTOMER';
  const [types, setTypes] = useState<Entry[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    const res = await api<Entry[]>('/lists/PROPERTY');
    setFailed(!res.ok);
    if (res.ok) setTypes(res.data);
  }, []);
  useEffect(() => {
    // The other roles add property in their own Parts.
    if (customer) void load();
    else router.replace('/app/listings');
  }, [customer, load, router]);
  if (!customer) return null;
  if (failed && !types) return <LoadFailed onRetry={() => void load()} />;

  const start = async (type: Entry) => {
    setBusy(true);
    setError(null);
    const res = await api<{ id: string }>('/my-listings', { method: 'POST', body: { purpose: 'SELL', typeId: type.id } });
    if (res.ok) return router.replace(`/app/listings/${res.data.id}/edit`);
    setBusy(false);
    setError(failText(res.error.code, messages));
  };
  return (
    <WizardFrame step="type" steps={listingSteps('HOME')} close={messages.common.cancel} busy={busy} onClose={() => router.push('/app/listings')} aside={<Preview listing={null} />}>
      <TypeCards types={types} value={null} busy={busy} onPick={(type) => void start(type)} />
      {error ? <OneLine className={guide.failed}>{error}</OneLine> : null}
    </WizardFrame>
  );
}
