'use client';

import { useCallback, useState } from 'react';
import { Button } from '../../../components/Button';
import { EmptyState } from '../../../components/EmptyState';
import { Icon } from '../../../components/icons';
import { ListFooter } from '../../../components/ListFooter';
import { OneLineText } from '../../../components/OneLine';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SelectBox } from '../../../components/SelectBox';
import { SkeletonList } from '../../../components/Skeleton';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import styles from './Approvals.module.css';
import { CHECK } from './DialogFrame';
import { FILTER, LateChip, MemberSearch, RoleTabs, SearchHelp } from './ListTools';
import { LoadFailed } from '../../../components/LoadFailed';
import { type ApprovalsSummary, flagTexts, isReady, type MemberRole, type WaitingRow } from './member-types';
import { ALERT, MemberLines } from './MemberRows';
import list from './Members.module.css';
import { TickBox } from './TickBox';
import { useDecision, useTicked } from './useApprovals';
import { FIRST, type Place, useList } from './useList';
import { useRefresh } from './useRefresh';

export const PICK = 'M4 7a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3zM9 12l2 2l4-4';
type Check = 'flagged' | 'ready';
interface View {
  role: MemberRole | null;
  check: Check | null;
  /** Only who waits a day or longer (from the to-do card of Home). */
  late: boolean;
  text: string;
  q: string;
  place: Place;
}
const EMPTY: View = { role: null, check: null, late: false, text: '', q: '', place: FIRST };

/** Phone and tablet: role chips, search, and everyone as lines of one card. "Select" turns the lines into tick boxes. */
export function ApprovalsPhone({ late = false }: { late?: boolean }) {
  const { messages } = usePreferences();
  const t = messages.admin;
  const [view, setView] = useState<View>({ ...EMPTY, late });
  const change = (next: Partial<View>) => setView((v) => ({ ...v, place: FIRST, ...next }));
  const [summary, setSummary] = useState<ApprovalsSummary | null>(null);
  const [picking, setPicking] = useState(false);
  const loadSummary = useCallback(async () => {
    const res = await api<ApprovalsSummary>(`/admin/approvals/summary${view.late ? '?late=1' : ''}`);
    if (res.ok) setSummary(res.data);
  }, [view.late]);
  useRefresh(loadSummary);

  const params = new URLSearchParams();
  if (view.role) params.set('role', view.role);
  if (view.check) params.set('check', view.check);
  if (view.late) params.set('late', '1');
  if (view.q) params.set('q', view.q);
  const query = params.toString();
  const queue = useList<WaitingRow>(`/admin/approvals${query ? `?${query}` : ''}`, view.place, (place) => setView((v) => ({ ...v, place })));
  const rows = queue.items ?? [];
  const tick = useTicked(rows, isReady);
  const stop = () => {
    setPicking(false);
    tick.clear();
  };
  const { ask, dialog } = useDecision(() => {
    stop();
    void queue.load();
    void loadSummary();
  });

  const choice: Record<Check, string> = { flagged: t.checkFirst, ready: t.ready };
  const selecting = picking && tick.ready.length > 0;
  const noOne = queue.items?.length === 0 && !query && !view.text;

  if (noOne) return <EmptyState title={t.queueTitle} sub={t.queueSub} />;
  return (
    <div className={list.page}>
      <div className={list.panel}>
        <div className={list.tools}>
          <RoleTabs role={view.role} counts={summary} onRole={(role) => change({ role })} />
          <div className={list.filterRow}>
            <SelectBox
              className={list.status}
              icon={FILTER}
              label={t.status}
              text={view.check ? choice[view.check] : t.status}
              value={view.check ?? ''}
              options={[{ value: '', label: t.all }, ...(['flagged', 'ready'] as const).map((c) => ({ value: c, label: choice[c] }))]}
              onChange={(v) => change({ check: v === 'flagged' || v === 'ready' ? v : null })}
            />
            <MemberSearch text={view.text} q={view.q} placeholder={t.searchPh} onText={(text) => setView((v) => ({ ...v, text }))} onSearch={(q) => change({ q })} />
          </div>
          <SearchHelp text={view.text} />
          {view.late ? <LateChip onClear={() => change({ late: false })} /> : null}
        </div>

        {!queue.items ? (
          <div className={list.quiet}>
            {queue.failed ? <LoadFailed onRetry={() => void queue.load()} /> : <SkeletonList rows={5} label={messages.common.loading} />}
          </div>
        ) : rows.length === 0 ? (
          <div className={list.quiet}>
            <EmptyState
              title={t.noneTitle}
              sub={t.noneSub}
              action={
                <Button size="md" onClick={() => setView(EMPTY)}>
                  {t.clear}
                </Button>
              }
            />
          </div>
        ) : (
          <>
            {selecting ? (
              <div className={styles.bar}>
                <button type="button" role="checkbox" aria-checked={tick.state === true} className={styles.all} onClick={tick.toggleAll}>
                  <TickBox />
                  {t.selectAllReady}
                </button>
                <button type="button" className={styles.link} onClick={stop}>
                  {messages.common.cancel}
                </button>
              </div>
            ) : (
              <div className={styles.bar}>
                <p className={styles.showing}>{fill(messages.pagination.showing, { a: queue.pager.from, b: queue.pager.to, n: queue.total })}</p>
                {tick.ready.length > 0 ? (
                  <button type="button" className={styles.link} onClick={() => setPicking(true)}>
                    <Icon path={PICK} size={18} />
                    {t.select}
                  </button>
                ) : null}
              </div>
            )}
            <MemberLines
              members={rows}
              onOpen={(member) => ask({ kind: 'card', member })}
              select={selecting ? tick : undefined}
              third={(m) =>
                flagTexts(t, m.flags).map((text) => (
                  <span key={text} className={styles.warning}>
                    <Icon path={ALERT} size={15} />
                    <OneLineText>{text}</OneLineText>
                  </span>
                ))
              }
            />
            {selecting ? (
              <div className={styles.approveBar}>
                <span aria-live="polite">{fill(t.selected, { n: tick.ticked.length })}</span>
                <Button size="md" className={styles.approveSelected} disabled={tick.ticked.length === 0} onClick={() => ask({ kind: 'together', members: tick.ticked })}>
                  <Icon path={CHECK} size={17} strokeWidth={2.4} />
                  {t.approveSelected}
                </Button>
              </div>
            ) : (
              <div className={list.foot}>
                <ListFooter {...queue.pager} />
              </div>
            )}
          </>
        )}
      </div>
      {dialog}
    </div>
  );
}
