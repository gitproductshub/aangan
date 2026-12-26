'use client';

import { useEffect, useState } from 'react';
import { useMessages } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { api } from '../../../lib/api';
import type { CustomerFull } from '../_customers/customer-types';
import { DealForm } from './DealForm';

/** A new deal; from the page of a customer his name stands there already. */
export function AddDeal({ customerId }: { customerId: string | null }) {
  const loading = useMessages().common.loading;
  const [customer, setCustomer] = useState<CustomerFull | null | undefined>(customerId ? undefined : null);
  useEffect(() => {
    if (customerId) void api<CustomerFull>(`/broker/customers/${customerId}`).then((res) => setCustomer(res.ok ? res.data : null));
  }, [customerId]);
  return customer === undefined ? <SkeletonList rows={4} label={loading} /> : <DealForm customer={customer ?? undefined} />;
}
