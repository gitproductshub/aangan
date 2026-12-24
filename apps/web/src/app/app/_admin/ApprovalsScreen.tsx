'use client';

import { useState } from 'react';
import { REFRESH_EVENT } from '../../../lib/live';
import { useMedia } from '../../../lib/useMedia';
import { ApprovalsPhone } from './ApprovalsPhone';
import { ApprovalsWeb } from './ApprovalsWeb';
import type { MemberDetail } from './member-types';
import { ReviewCard } from './ReviewCard';
import { useOpenItem } from './useOpenItem';

/**
 * Super Admin > Approvals (P1 Demo, V5-21; LOCKED look of 22 Dec: design-reference/superadmin-approvals): accounts waiting
 * for a decision, the ones with a warning first, longest waiting on top. A computer and a phone have different layouts.
 * `open`: a member whose card is open at once.
 */
export function ApprovalsScreen({ open }: { open?: string }) {
  const wide = useMedia('(min-width: 1200px)');
  const [member, setMember] = useState<MemberDetail | null>(null);
  useOpenItem<MemberDetail>(open ? `/admin/members/${encodeURIComponent(open)}` : null, setMember);
  return (
    <>
      {wide ? <ApprovalsWeb /> : <ApprovalsPhone />}
      {member ? (
        <ReviewCard
          member={member}
          onClose={() => setMember(null)}
          onDone={() => {
            setMember(null);
            // The list under the card loads again.
            window.dispatchEvent(new Event(REFRESH_EVENT));
          }}
        />
      ) : null}
    </>
  );
}
