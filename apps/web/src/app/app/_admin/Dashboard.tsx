'use client';

import { useCallback, useEffect, useState } from 'react';
import { LoadFailed } from '../../../components/LoadFailed';
import { api } from '../../../lib/api';
import { todayDay } from '../../../lib/date';
import { useMember } from '../member-context';
import { useControlTable } from './ControlTable';
import styles from './Dashboard.module.css';
import type { DashboardData, TodoSummary } from './dashboard-types';
import { DashChanges, DashLatest, DashNewest } from './DashLatest';
import { DashListings } from './DashListings';
import { DashJoined, DashMembers } from './DashMembers';
import { DashNumbers } from './DashNumbers';
import { DashLeads, DashSite } from './DashSite';
import { DashTodo } from './DashTodo';
import { DashTop } from './DashTop';
import { newMembersVisit } from './members-kept';
import { useRefresh } from './useRefresh';

/** Coming back to Home shows the last numbers at once, then the new ones (this tab, this login only). */
let kept: { adminId: string; data: DashboardData } | null = null;

/** The day chosen in the calendar, also after a look at one of its items; a new morning starts with today. */
let keptDay: { adminId: string; on: string; day: string } | null = null;

/**
 * Super Admin > Home (P1 Dashboard; design-reference/superadmin-dashboard, 24/12/2026; Phase 2.7). One question to the server
 * for the whole page, one more for the Listings card. Cards of later Parts (leads, income, ...) are added here when their feature is built: the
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
  const today = todayDay();
  const [picked, setPicked] = useState<string | null>(() => (keptDay?.adminId === adminId && keptDay.on === todayDay() ? keptDay.day : null));
  const day = picked === today ? null : picked;
  const [ofDay, setOfDay] = useState<{ day: string; todo: TodoSummary | null } | null>(null);
  const loadDay = useCallback(async () => {
    if (!day) return;
    const res = await api<TodoSummary>(`/admin/todo/day?day=${day}`);
    setOfDay((old) => (res.ok ? { day, todo: res.data } : old?.day === day && old.todo ? old : { day, todo: null }));
  }, [day]);
  useRefresh(loadDay);
  const pick = (to: string) => {
    keptDay = to === today ? null : { adminId, on: today, day: to };
    setPicked(to === today ? null : to);
  };
  useEffect(newMembersVisit, []);

  const top = <DashTop wide={wide} day={day ?? today} onDay={pick} />;
  if (!data && failed) {
    return (
      <div className={styles.page}>
        {top}
        <div className={styles.card}>
          <LoadFailed onRetry={() => void load()} />
        </div>
      </div>
    );
  }
  const numbers = <DashNumbers data={data} />;
  const now = ofDay && ofDay.day === day ? ofDay : null;
  const todo = <DashTodo todo={day ? (now?.todo ?? null) : (data?.todo ?? null)} wide={wide} day={day} onToday={() => pick(today)} failed={now && !now.todo ? () => void loadDay() : undefined} />;
  return (
    <div className={styles.page}>
      {top}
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
          <div className={styles.twoOne}>
            <DashLeads data={data} wide />
            <DashSite data={data} />
          </div>
          <DashListings wide />
          <DashNewest data={data} />
        </>
      ) : (
        <>
          {todo}
          {numbers}
          <DashJoined data={data} wide={false} />
          <DashLeads data={data} wide={false} />
          <DashMembers data={data} wide={false} />
          <DashListings wide={false} />
          <DashSite data={data} />
          <DashLatest data={data} />
        </>
      )}
    </div>
  );
}
