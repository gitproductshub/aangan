'use client';

import { useMessages } from '../../../components/PreferencesProvider';
import { PAPER } from '../../../lib/page-icons';
import { Nothing } from '../_admin/ControlTable';
import property from '../_property/Property.module.css';
import { useMember } from '../member-context';
import type { AgreementKind } from './agreement-types';

/** Super Admin switched new agreements of this kind off (V4-1; Phase 10.8). What runs goes on. */
export const useKindOff = (kind: AgreementKind | 'FOR_OWNER'): boolean => useMember().noNew?.includes(kind) ?? false;

/** Stands there instead of the form or the button: said at once, not after everything is filled in. */
export function KindOff() {
  const { offNow } = useMessages().agreement;
  return (
    <section className={property.card}>
      <Nothing icon={PAPER} title={offNow[0] ?? ''} sub={offNow[1]} />
    </section>
  );
}
