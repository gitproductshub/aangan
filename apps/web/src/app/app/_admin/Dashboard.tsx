'use client';

import { useCallback, useEffect, useState } from 'react';
import { LoadFailed } from '../../../components/LoadFailed';
import { api } from '../../../lib/api';
import { useMember } from '../member-context';
import { useControlTable } from './ControlTable';
import styles from './Dashboard.module.css';
import type { DashboardData } from './dashboard-types';
import { DashChanges, DashLatest, DashNewest } from './DashLatest';
import { DashJoined, DashMembers } from './DashMembers';
import { DashNumbers } from './DashNumbers';
import { DashTodo } from './DashTodo';
import { newMembersVisit } from './members-kept';
import { SearchLink } from './SearchLink';
import { useRefresh } from './useRefresh';

/** Coming back to Home shows the last numbers at once, then the new ones (this tab, this login only). */
let kept: { adminId: string; data: DashboardData } | null = null;

/**
 * Super Admin > Home (P1 Dashboard; design-reference/superadmin-dashboard, 24/12/2026; Phase 2.7). One question to the server
 * for the whole page. Cards of later Parts (listings, leads, income, ...) are added here when their feature is built: the
 * list and the design are in DECISIONS.md.
 */
export function Dashboard() {
  const adminId = useMember().id;
  const wide = useControlTable();
  const [data, setData] = useState<DashboardData | null>(() => (kept?.adminId === adminId ? kept.data : null));
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    const res = await api<DashboardData>('/admin/dashboard');
    setFailed(!res.ok);
    if (!res.ok) return;
    kept = { adminId, data: res.data };
    setData(res.data);
  }, [adminId]);
  useRefresh(load);
  useEffect(newMembersVisit, []);

  if (!data && failed) {
    return (
      <div className={styles.page}>
        <SearchLink />
        <div className={styles.card}>
          <LoadFailed onRetry={() => void load()} />
        </div>
      </div>
    );
  }
  const numbers = <DashNumbers data={data} />;
  const todo = <DashTodo todo={data?.todo ?? null} wide={wide} />;
  return (
    <div className={styles.page}>
      <SearchLink />
      {/* A computer shows the numbers first, a phone the work. */}
      {wide ? (
        <>
          {numbers}
          {todo}
          <div className={styles.thirds}>
            <DashJoined data={data} wide />
            <DashMembers data={data} wide />
            <DashChanges data={data} />
          </div>
          <DashNewest data={data} />
        </>
      ) : (
        <>
          {todo}
          {numbers}
          <DashJoined data={data} wide={false} />
          <DashMembers data={data} wide={false} />
          <DashLatest data={data} />
        </>
      )}
    </div>
  );
}
