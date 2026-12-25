'use client';

import type { CustomerMode } from '@aangan/validation';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { LoadFailed } from '../../../components/LoadFailed';
import { useMessages } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { api } from '../../../lib/api';
import { takeThen } from '../_agreement/then';
import { useRefresh } from '../_admin/useRefresh';
import { Drafts } from '../_property/Drafts';
import { StillThere, useMySummary } from '../_property/StillThere';
import { HomeLinks } from '../_help/HomeLinks';
import { useMember } from '../member-context';
import { AboutMe } from './AboutMe';
import { BoardNewest, BoardPeople } from './BoardLists';
import { BoardNumbers } from './BoardNumbers';
import styles from './Customer.module.css';
import type { CustomerStart } from './customer-types';
import { Guide, wasChanging } from './Guide';
import { ModeJobs } from './ModeJobs';
import { ModeSwitch } from './ModeSwitch';
import { useBoard } from './useBoard';

/** Coming back to Home shows it at once, then what is new (this tab, this login only). */
let kept: { memberId: string; start: CustomerStart } | null = null;

/**
 * Home of a customer (P5 Mode switch, Onboarding; Phase 3.1): the first time four short questions, then the BUY / SELL / RENT
 * switch with the numbers of that mode, what can be done, the next visits and enquiries, and the newest properties (Phase 3.10).
 */
export function CustomerHome() {
  const { id } = useMember();
  const loading = useMessages().common.loading;
  const [start, setStart] = useState<CustomerStart | null>(() => (kept?.memberId === id ? kept.start : null));
  const [failed, setFailed] = useState(false);
  const [changing, setChanging] = useState(() => wasChanging(id));
  const show = useCallback(
    (next: CustomerStart) => {
      kept = { memberId: id, start: next };
      setStart(next);
    },
    [id],
  );
  const load = useCallback(async () => {
    const res = await api<CustomerStart>('/customer/start');
    setFailed(!res.ok);
    if (res.ok) show(res.data);
  }, [show]);
  useRefresh(load);
  const { summary, reload } = useMySummary();
  const board = useBoard(id);
  const router = useRouter();
  useEffect(() => {
    const then = takeThen();
    if (then) router.replace(then);
  }, [router]);

  if (!start) return <div className={styles.page}>{failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={3} label={loading} />}</div>;
  if (start.guide || changing) {
    return (
      <Guide
        start={start}
        first={start.guide}
        onClose={() => setChanging(false)}
        onDone={(next) => {
          show({ ...start, ...next, guide: false });
          setChanging(false);
        }}
      />
    );
  }
  // At once on the screen; the server remembers it for the next time and the other device.
  const pick = (mode: CustomerMode) => {
    show({ ...start, mode });
    void api('/customer/mode', { method: 'POST', body: { mode } });
  };
  return (
    <div className={styles.page}>
      <Drafts summary={summary} reload={reload} />
      <ModeSwitch mode={start.mode} onPick={pick} />
      <StillThere summary={summary} reload={reload} />
      <BoardNumbers mode={start.mode} board={board} summary={summary} />
      <div className={styles.columns}>
        <div className={styles.columnSide}>
          <ModeJobs mode={start.mode} kinds={start.kinds} />
          <BoardPeople mode={start.mode} board={board} />
        </div>
        <div className={styles.columnSide}>
          <AboutMe start={start} onChange={() => setChanging(true)} />
          <HomeLinks />
        </div>
      </div>
      <BoardNewest mode={start.mode} board={board} />
    </div>
  );
}
