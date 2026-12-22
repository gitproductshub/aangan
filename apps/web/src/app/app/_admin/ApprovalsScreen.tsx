'use client';

import { useState } from 'react';
import { Button } from '../../../components/Button';
import { Card } from '../../../components/Card';
import { EmptyState } from '../../../components/EmptyState';
import { ListFooter } from '../../../components/ListFooter';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { fill } from '../../../i18n/config';
import { ActionDialog, type MemberAction } from './ActionDialog';
import styles from './Admin.module.css';
import { LoadFailed } from './LoadFailed';
import type { WaitingRow } from './member-types';
import { MemberRowLink } from './MemberRowLink';
import { FIRST, useList } from './useList';

/** Super Admin > Approvals (P1 Demo, V5-21): accounts waiting for a decision, longest waiting first, with the reason. */
export function ApprovalsScreen() {
  const { messages } = usePreferences();
  const t = messages.admin;
  const [place, setPlace] = useState(FIRST);
  const [open, setOpen] = useState<{ action: MemberAction; member: WaitingRow } | null>(null);
  const list = useList<WaitingRow>('/admin/approvals', place, setPlace);

  if (!list.items) return list.failed ? <LoadFailed onRetry={() => void list.load()} /> : <SkeletonList rows={3} label={messages.common.loading} />;
  return (
    <div className={styles.page}>
      {list.items.length === 0 ? (
        <EmptyState title={t.queueTitle} sub={t.queueSub} />
      ) : (
        <>
          <p className={styles.count}>{fill(t.waiting, { n: list.total })}</p>
          <div className={styles.queue}>
            {list.items.map((m) => (
              <Card key={m.id} padded={false} className={styles.list}>
                <MemberRowLink member={m} />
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
      <ListFooter {...list.pager} />
      {open ? (
        <ActionDialog
          action={open.action}
          member={open.member}
          onClose={() => setOpen(null)}
          onDone={() => {
            setOpen(null);
            void list.load();
          }}
        />
      ) : null}
    </div>
  );
}
