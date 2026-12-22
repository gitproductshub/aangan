'use client';

import { useState } from 'react';
import { Button } from '../../../components/Button';
import { Card } from '../../../components/Card';
import { EmptyState } from '../../../components/EmptyState';
import { CursorPagination } from '../../../components/Pagination';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { fill } from '../../../i18n/config';
import { ActionDialog, type MemberAction } from './ActionDialog';
import styles from './Admin.module.css';
import { LoadFailed } from './LoadFailed';
import type { WaitingRow } from './member-types';
import { MemberRowLink } from './MemberRowLink';
import { useCursorList } from './useCursorList';

/** Super Admin > Approvals (P1 Demo, V5-21): accounts waiting for a decision, longest waiting first, with the reason. */
export function ApprovalsScreen() {
  const { messages } = usePreferences();
  const t = messages.admin;
  const [cursors, setCursors] = useState<string[]>([]);
  const [open, setOpen] = useState<{ action: MemberAction; member: WaitingRow } | null>(null);
  const list = useCursorList<WaitingRow>('/admin/approvals', cursors, setCursors);

  if (!list.data) return list.failed ? <LoadFailed onRetry={() => void list.load()} /> : <SkeletonList rows={3} label={messages.common.loading} />;
  return (
    <div className={styles.page}>
      {list.data.items.length === 0 ? (
        <EmptyState title={t.queueTitle} sub={t.queueSub} />
      ) : (
        <>
          {list.count !== null ? <p className={styles.count}>{fill(t.waiting, { n: list.count })}</p> : null}
          <div className={styles.queue}>
            {list.data.items.map((m) => (
              <Card key={m.id} padded={false} className={styles.list}>
                <MemberRowLink member={m} joined />
                <div className={styles.decide}>
                  <Button size="md" fullWidth aria-label={`${t.approve}: ${m.fullName}`} onClick={() => setOpen({ action: 'approve', member: m })}>
                    {t.approve}
                  </Button>
                  <Button variant="secondary" size="md" fullWidth aria-label={`${t.reject}: ${m.fullName}`} onClick={() => setOpen({ action: 'reject', member: m })}>
                    {t.reject}
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        </>
      )}
      <CursorPagination {...list.pager} />
      {open ? (
        <ActionDialog
          action={open.action}
          member={open.member}
          onClose={() => setOpen(null)}
          onDone={() => {
            setOpen(null);
            // The last one of a later page is gone: back to the page before.
            if (list.data?.items.length === 1 && cursors.length > 0) setCursors(cursors.slice(0, -1));
            else void list.load();
          }}
        />
      ) : null}
    </div>
  );
}
