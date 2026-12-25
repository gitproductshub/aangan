'use client';

import { useState } from 'react';
import { usePreferences } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { MemberFinder } from './MemberFinder';
import type { MemberDetail, MemberListRow } from './member-types';
import { ReasonDialog } from './ReasonDialog';

/** Two accounts of one person (P1 Members): find the other one (same role), then close it with a reason. */
export function MergeDialog({ member, onClose, onDone }: { member: MemberDetail; onClose: () => void; onDone: () => void }) {
  const t = usePreferences().messages.admin;
  const [other, setOther] = useState<MemberListRow | null>(null);
  if (!other) return <MemberFinder title={t.mergeFind} sub={t.mergeFindSub} role={member.role} not={member.id} onPick={setOther} onClose={onClose} />;
  return (
    <ReasonDialog
      danger
      title={t.mergeTitle}
      sub={fill(t.mergeSub, { o: `${other.fullName} (${other.email})`, name: `${member.fullName} (${member.email})` })}
      button={t.mergeDo}
      send={(reason) => api(`/admin/members/${member.id}/merge`, { method: 'POST', body: { otherId: other.id, reason } })}
      onClose={onClose}
      onDone={onDone}
    />
  );
}
