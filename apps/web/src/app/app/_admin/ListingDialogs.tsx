'use client';

import { REFUSALS } from '@aangan/validation';
import { useState } from 'react';
import { usePreferences } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { useMember } from '../member-context';
import { type AdminListingFull, type AdminListingLine, nameOf } from './listing-types';
import { MemberFinder } from './MemberFinder';
import type { MemberListRow } from './member-types';
import { ReasonDialog } from './ReasonDialog';

export type Decision = 'approve' | 'reject';
/** On the server a step of its own, with a right of its own (Phase 9.7). */
type Together = Decision | 'hide';

/** Approve = a question; not approve and take down = with the reason the owner reads. One listing or several. */
export function DecideDialog({ what, listings, onClose, onDone }: { what: Together; listings: Omit<AdminListingLine, 'reports'>[]; onClose: () => void; onDone: () => void }) {
  const { messages, locale } = usePreferences();
  const t = messages.listings;
  const toast = useToast();
  const staff = useMember().role === 'STAFF';
  const [only] = listings;
  const one = listings.length === 1 && only ? only : null;
  const down = what === 'reject' && one !== null && one.status !== 'WAITING';
  const n = { n: listings.length };
  const hide = messages.listingHelp.steps.hide;
  const title = what === 'hide' ? (one ? hide[0] ?? '' : fill(messages.listingHelp.hideMany, n)) : down ? t.downTitle : what === 'approve' ? (one ? t.approveTitle : fill(t.approveMany, n)) : one ? t.rejectTitle : fill(t.rejectMany, n);
  const sub = what === 'hide' ? (hide[1] ?? '') : down ? t.downSub : what === 'approve' ? t.approveSub : t.rejectSub;
  return (
    <ReasonDialog<{ done: number; skipped: number } | undefined>
      title={title}
      sub={one ? `${nameOf(one, messages, locale)}, ${one.owner.fullName}. ${sub}` : sub}
      button={what === 'hide' ? (hide[0] ?? '') : down ? t.down : messages.admin[what]}
      noReason={what === 'approve'}
      danger={down || what === 'hide'}
      ready={staff && what === 'reject' ? REFUSALS.map((r) => r[locale]) : []}
      send={(reason) =>
        what === 'hide'
          ? api('/admin/listings/together/hide', { method: 'POST', body: { ids: listings.map((l) => l.id), reason } })
          : one
          ? api(`/admin/listings/${one.id}/${what}`, { method: 'POST', body: what === 'reject' ? { reason } : {} })
          : api('/admin/listings/together', { method: 'POST', body: { ids: listings.map((l) => l.id), action: what, ...(what === 'reject' ? { reason } : {}) } })
      }
      onClose={onClose}
      onDone={(many) => {
        toast(one || !many ? (what === 'approve' ? t.approved : t.rejected) : [fill(t.manyDone, { n: many.done }), many.skipped > 0 ? fill(t.manySkipped, { n: many.skipped }) : ''].filter(Boolean).join(' · '));
        onDone();
      }}
    />
  );
}

/** "Listing ka owner badalna" (P1 Members): find the new one, then the reason. */
export function OwnerDialog({ listing, onClose, onDone }: { listing: AdminListingFull; onClose: () => void; onDone: () => void }) {
  const t = usePreferences().messages.listings;
  const toast = useToast();
  const [next, setNext] = useState<MemberListRow | null>(null);
  if (!next) return <MemberFinder title={t.newOwner} sub={t.newOwnerSub} role="CUSTOMER" status="ACTIVE" not={listing.owner.id} onPick={setNext} onClose={onClose} />;
  return (
    <ReasonDialog
      title={fill(t.newOwnerAsk, { name: next.fullName })}
      sub={fill(t.newOwnerAskSub, { name: next.fullName })}
      button={t.newOwner}
      send={(reason) => api(`/admin/listings/${listing.id}/owner`, { method: 'POST', body: { memberId: next.id, reason } })}
      onClose={onClose}
      onDone={() => {
        toast(t.newOwnerDone);
        onDone();
      }}
    />
  );
}
