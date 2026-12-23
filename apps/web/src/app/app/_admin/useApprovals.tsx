'use client';

import { type ReactNode, useState } from 'react';
import { ActionDialog } from './ActionDialog';
import { ApproveTogether } from './ApproveTogether';
import { isReady, type MemberRow, type WaitingRow } from './member-types';
import { ReviewCard } from './ReviewCard';

type Open = { kind: 'approve' | 'reject' | 'card'; member: WaitingRow } | { kind: 'together'; members: WaitingRow[] };

/** What is open over the queue: the member card, one decision, or "Approve selected". */
export function useDecision(onDone: () => void): { ask: (next: Open) => void; dialog: ReactNode } {
  const [open, setOpen] = useState<Open | null>(null);
  const close = { onClose: () => setOpen(null), onDone: () => { setOpen(null); onDone(); } };
  const dialog = !open ? null : open.kind === 'together' ? (
    <ApproveTogether members={open.members} {...close} />
  ) : open.kind === 'card' ? (
    <ReviewCard member={open.member} {...close} />
  ) : (
    <ActionDialog action={open.kind} member={open.member} {...close} />
  );
  return { ask: setOpen, dialog };
}

/**
 * Ticked members. Only those on the screen now that may be ticked (`can`; the queue: nothing needs a closer look) count:
 * what is changed is always what is seen.
 */
export function useTicked<T extends MemberRow>(rows: T[], can: (m: MemberRow) => boolean = isReady) {
  const [ids, setIds] = useState<ReadonlySet<string>>(new Set());
  const ready = rows.filter(can);
  const ticked = ready.filter((m) => ids.has(m.id));
  const all = ready.length > 0 && ticked.length === ready.length;
  return {
    can,
    ready,
    ticked,
    state: all ? true : ticked.length > 0 ? ('mixed' as const) : false,
    has: (m: T) => ids.has(m.id),
    toggle: (m: T) => setIds((old) => new Set(old.has(m.id) ? [...old].filter((id) => id !== m.id) : [...old, m.id])),
    toggleAll: () => setIds(new Set(all ? [] : ready.map((m) => m.id))),
    clear: () => setIds(new Set()),
  };
}
