'use client';

import Link from 'next/link';
import { useCallback, useState } from 'react';
import { Icon, ICON } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { OptionGroup } from '../../../components/OptionGroup';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { api } from '../../../lib/api';
import admin from './Admin.module.css';
import styles from './Demo.module.css';
import type { DemoOverview } from './demo-types';
import { DemoInvites } from './DemoInvites';
import { DemoMembers } from './DemoMembers';
import { DemoRules } from './DemoRules';
import { useRefresh } from './useRefresh';

/**
 * Super Admin > Settings > Demo (P1 Demo, Phase 2.3): who has a demo now and what to do with it, the rules for new
 * members, and the invite codes.
 */
export function DemoScreen() {
  const { messages } = usePreferences();
  const t = messages.demo;
  const [tab, setTab] = useState<'members' | 'rules' | 'invites'>('members');
  const [overview, setOverview] = useState<DemoOverview | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    const res = await api<DemoOverview>('/admin/demo');
    setFailed(!res.ok);
    if (res.ok) setOverview(res.data);
  }, []);
  useRefresh(load);

  return (
    <div className={styles.page}>
      <div className={styles.top}>
        <Link href="/app/settings" className={admin.back}>
          <Icon path={ICON.chevronLeft} size={18} />
          {messages.panel.title.settings}
        </Link>
        <div className={styles.tabs}>
          <OptionGroup
            label={t.title}
            value={tab}
            onChange={setTab}
            options={[
              { value: 'members', label: t.tabMembers },
              { value: 'rules', label: t.tabRules },
              { value: 'invites', label: t.tabInvites },
            ]}
          />
        </div>
      </div>
      {tab === 'invites' ? (
        <DemoInvites />
      ) : !overview ? (
        failed ? (
          <LoadFailed onRetry={() => void load()} />
        ) : (
          <SkeletonList rows={5} label={messages.common.loading} />
        )
      ) : tab === 'members' ? (
        <DemoMembers summary={overview.summary} onChanged={load} />
      ) : (
        <DemoRules setting={overview.setting} onSaved={(setting) => setOverview({ ...overview, setting })} onApplied={load} />
      )}
    </div>
  );
}
