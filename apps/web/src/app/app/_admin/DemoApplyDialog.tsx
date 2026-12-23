'use client';

import { useCallback, useState } from 'react';
import { usePreferences } from '../../../components/PreferencesProvider';
import { LoadFailed } from '../../../components/LoadFailed';
import { SkeletonList } from '../../../components/Skeleton';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import admin from './Admin.module.css';
import styles from './Demo.module.css';
import type { DemoApplyPreview } from './demo-types';
import { DialogFrame } from './DialogFrame';
import { ReasonDialog } from './ReasonDialog';
import { useRefresh } from './useRefresh';

/** "Apply to running demos" (P1 Demo): first the numbers, then the button. Own days and demos that would be over stay. */
export function DemoApplyDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { messages } = usePreferences();
  const t = messages.demo;
  const toast = useToast();
  const [preview, setPreview] = useState<DemoApplyPreview | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    const res = await api<DemoApplyPreview>('/admin/demo/apply');
    setFailed(!res.ok);
    if (res.ok) setPreview(res.data);
  }, []);
  useRefresh(load);

  if (!preview) {
    return (
      <DialogFrame title={t.apply} busy={false} error={null} onClose={onClose}>
        {failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={2} label={messages.common.loading} />}
      </DialogFrame>
    );
  }
  const n = preview.longer + preview.shorter;
  return (
    <ReasonDialog<{ changed: number }>
      title={t.apply}
      sub={n > 0 ? t.applyHow : t.applyNone}
      button={n > 0 ? fill(t.applyDo, { n }) : t.apply}
      noReason
      blocked={n === 0}
      send={() => api('/admin/demo/apply', { method: 'POST', body: { expect: n } })}
      onClose={onClose}
      onDone={(done) => {
        toast(fill(t.applied, { n: done.changed }));
        onDone();
      }}
    >
      <dl className={`${admin.facts} ${styles.counts}`}>
        {(
          [
            [t.longer, preview.longer],
            [t.shorter, preview.shorter],
            [t.same, preview.same],
            [t.own, preview.own],
            [t.wouldEnd, preview.wouldEnd],
          ] as const
        ).map(([label, value]) => (
          <div key={label} className={admin.fact}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </ReasonDialog>
  );
}
