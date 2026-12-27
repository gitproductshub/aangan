'use client';

import { tradesIn } from '@aangan/validation';
import { useEffect, useState } from 'react';
import { api } from '../../../lib/api';
import type { CustomerStart } from '../_customer/customer-types';
import type { Entry } from '../_property/property-types';
import { useMember } from '../member-context';

const has = (e: Entry, name: string) => [e.en, e.hi, e.gu].some((n) => n?.toLowerCase() === name.trim().toLowerCase());

/** Kinds (a developer: only land), cities and the areas of the chosen city. `onOwnCity`: the member's own city, asked once; null = the city is known already. */
export function useLists(cityId: string | null, onOwnCity: ((cityId: string | null) => void) | null) {
  const { role } = useMember();
  const [types, setTypes] = useState<Entry[]>([]);
  const [cities, setCities] = useState<Entry[]>([]);
  const [areas, setAreas] = useState<{ of: string; list: Entry[] }>({ of: '', list: [] });
  useEffect(() => {
    void api<Entry[]>('/lists/PROPERTY').then((res) => res.ok && setTypes(res.data.filter((e) => tradesIn(role, 'SELL', e.form ?? 'OTHER'))));
    void Promise.all([api<Entry[]>('/lists/CITY'), onOwnCity ? api<Pick<CustomerStart, 'city'>>(role === 'DEVELOPER' ? '/builder/company' : '/customer/start') : null]).then(([list, start]) => {
      if (list.ok) setCities(list.data);
      if (!start) return;
      const own = start.ok && list.ok ? list.data.find((c) => has(c, start.data.city ?? '')) : undefined;
      onOwnCity?.(own?.id ?? null);
    });
    // Once: the first view is the one that counts.
  }, []);
  useEffect(() => {
    if (cityId) void api<Entry[]>(`/lists/AREA?of=${cityId}`).then((res) => res.ok && setAreas({ of: cityId, list: res.data }));
  }, [cityId]);
  return { types, cities, areas: areas.of === cityId ? areas.list : [] };
}
