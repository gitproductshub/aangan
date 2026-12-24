'use client';

import { useCallback, useState } from 'react';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { api } from '../../../lib/api';
import { BackToSettings } from './BackToSettings';
import type { DemoList, DemoOverview } from './demo-types';
import { DemoInvites } from './DemoInvites';
import { DemoMembers } from './DemoMembers';
import { DemoRules } from './DemoRules';
import lines from './ControlLines.module.css';
import { ControlCard, ControlTabs, useControlTable } from './ControlTable';
import control from './ControlTable.module.css';
import members from './Members.module.css';
import { useRefresh } from './useRefresh';

/**
 * Super Admin > Settings > Demo (P1 Demo, Phase 2.3): who has a demo now and what to do with it, the rules for new
 * members, and the invite codes. `show` / `open`: the list and the member of a line on the dashboard.
 */
export function DemoScreen({ start, show, open }: { start: 'members' | 'invites'; show?: DemoList; open?: string }) {
  const { messages } = usePreferences();
  const t = messages.demo;
  const wide = useControlTable();
  const [tab, setTab] = useState<'members' | 'rules' | 'invites'>(start);
  const [overview, setOverview] = useState<DemoOverview | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    const res = await api<DemoOverview>('/admin/demo');
    setFailed(!res.ok);
    if (res.ok) setOverview(res.data);
  }, []);
  useRefresh(load);

  const tabs = (
    <ControlTabs
      label={t.title}
      value={tab}
      onChange={setTab}
      options={[
        { value: 'members', label: t.tabMembers },
        { value: 'rules', label: t.tabRules },
        { value: 'invites', label: t.tabInvites },
      ]}
    />
  );
  const waiting = failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={5} label={messages.common.loading} />;
  const rules = overview ? <DemoRules setting={overview.setting} defaults={overview.defaults} onSaved={(setting) => setOverview({ ...overview, setting })} onApplied={load} /> : null;
  if (wide) {
    return (
      <div className={`${members.page} ${control.page}`}>
        <BackToSettings />
        {tab === 'invites' ? (
          <DemoInvites tabs={tabs} />
        ) : overview && tab === 'members' ? (
          <DemoMembers summary={overview.summary} onChanged={load} tabs={tabs} show={show} open={open} />
        ) : (
          <ControlCard head={tabs}>
            <div className={control.body}>{rules ?? waiting}</div>
          </ControlCard>
        )}
      </div>
    );
  }
  return (
    <div className={lines.page}>
      <BackToSettings />
      {tabs}
      {tab === 'invites' ? (
        <DemoInvites />
      ) : !overview ? (
        waiting
      ) : tab === 'members' ? (
        <DemoMembers summary={overview.summary} onChanged={load} show={show} open={open} />
      ) : (
        rules
      )}
    </div>
  );
}
