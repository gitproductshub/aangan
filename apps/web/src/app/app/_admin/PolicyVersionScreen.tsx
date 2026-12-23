'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import type { PolicyTexts } from '@aangan/validation';
import { EmptyState } from '../../../components/EmptyState';
import { Icon, ICON } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { api } from '../../../lib/api';
import admin from './Admin.module.css';
import type { PolicyVersion } from './policy-types';
import { PolicyReader } from './PolicyReader';

/** One published version, only to read. */
export function PolicyVersionScreen({ id }: { id: string }) {
  const { messages } = usePreferences();
  const t = messages.policyEdit;
  const [version, setVersion] = useState<(PolicyVersion & { texts: PolicyTexts }) | null>(null);
  const [problem, setProblem] = useState<'missing' | 'failed' | null>(null);
  const load = useCallback(async () => {
    const res = await api<PolicyVersion & { texts: PolicyTexts }>(`/admin/policy/versions/${encodeURIComponent(id)}`);
    if (res.ok) setVersion(res.data);
    setProblem(res.ok ? null : res.status === 404 || res.status === 400 ? 'missing' : 'failed');
  }, [id]);
  useEffect(() => void load(), [load]);
  return (
    <div className={admin.page}>
      <Link href="/app/settings/policy" className={admin.back}>
        <Icon path={ICON.chevronLeft} size={18} />
        {t.title}
      </Link>
      {version ? (
        <PolicyReader version={version} texts={version.texts} />
      ) : problem === 'missing' ? (
        <EmptyState title={t.errMissing} />
      ) : problem ? (
        <LoadFailed onRetry={() => void load()} />
      ) : (
        <SkeletonList rows={5} label={messages.common.loading} />
      )}
    </div>
  );
}
