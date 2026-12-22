'use client';

import { useMedia } from '../../../lib/useMedia';
import { ApprovalsPhone } from './ApprovalsPhone';
import { ApprovalsWeb } from './ApprovalsWeb';

/**
 * Super Admin > Approvals (P1 Demo, V5-21; LOCKED look of 22 Dec: design-reference/superadmin-approvals): accounts waiting
 * for a decision, the ones with a warning first, longest waiting on top. A computer and a phone have different layouts.
 */
export function ApprovalsScreen() {
  return useMedia('(min-width: 1200px)') ? <ApprovalsWeb /> : <ApprovalsPhone />;
}
