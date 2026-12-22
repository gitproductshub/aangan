'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '../../../components/Button';
import { EmptyState } from '../../../components/EmptyState';
import { ListFooter } from '../../../components/ListFooter';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SelectBox } from '../../../components/SelectBox';
import { SkeletonList } from '../../../components/Skeleton';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { useMedia } from '../../../lib/useMedia';
import { useMember } from '../member-context';
import { FILTER, MemberSearch, RoleTabs, SearchHelp } from './ListTools';
import { LoadFailed } from './LoadFailed';
import { MEMBER_STATES, type MemberListRow, type MemberRole, type MembersSummary, STATE_TONE, type StateFilter } from './member-types';
import { MemberLines, MemberTable } from './MemberRows';
import styles from './Members.module.css';
import { MembersTop } from './MembersTop';
import { ReviewCard } from './ReviewCard';
import { FIRST, type Place, useList } from './useList';
import { useRefresh } from './useRefresh';

interface View {
  role: MemberRole | null;
  status: StateFilter | null;
  text: string;
  q: string;
  place: Place;
}
const STATE_CHOICES: StateFilter[] = [...MEMBER_STATES, 'HELD'];
const EMPTY: View = { role: null, status: null, text: '', q: '', place: FIRST };
/** Filters and page stay while the admin opens a member and comes back (this tab, this login only). */
let kept: { adminId: string; view: View } | null = null;

/**
 * Super Admin > Members (P1 Members, V5-33; design-reference/superadmin-members): four cards, the orange strip when
 * someone waits, role tabs, status filter and search; a table on a computer, all members as lines of one card on a phone.
 */
export function MembersScreen() {
  const { messages } = usePreferences();
  const t = messages.admin;
  const adminId = useMember().id;
  const wide = useMedia('(min-width: 1200px)');
  const roomy = useMedia('(min-width: 1400px)');
  const [view, setView] = useState<View>(() => (kept?.adminId === adminId ? kept.view : EMPTY));
  const [summary, setSummary] = useState<MembersSummary | null>(null);
  const [open, setOpen] = useState<MemberListRow | null>(null);
  useEffect(() => {
    kept = { adminId, view };
  }, [adminId, view]);
  const change = (next: Partial<View>) => setView((v) => ({ ...v, place: FIRST, ...next }));

  const loadSummary = useCallback(async () => {
    const res = await api<MembersSummary>('/admin/members/summary');
    if (res.ok) setSummary(res.data);
  }, []);
  useRefresh(loadSummary);

  const params = new URLSearchParams();
  if (view.role) params.set('role', view.role);
  if (view.status) params.set('status', view.status);
  if (view.q) params.set('q', view.q);
  const query = params.toString();
  const list = useList<MemberListRow>(`/admin/members${query ? `?${query}` : ''}`, view.place, (place) => setView((v) => ({ ...v, place })));

  const stateName = (s: StateFilter) => (s === 'HELD' ? t.held : t.state[s]);
  const state = view.status ? stateName(view.status) : null;
  // A card shows its members in the list below: every other filter is off, so the list has as many as the card says.
  const panel = useRef<HTMLDivElement>(null);
  const fromCard = (status: StateFilter | null) => {
    setView({ ...EMPTY, status });
    if (!wide) panel.current?.scrollIntoView({ behavior: 'smooth' });
  };
  const noFilter = !view.role && !view.text;
  const shownRows = list.items ?? [];

  return (
    <div className={styles.page}>
      <MembersTop summary={summary} shown={noFilter ? view.status : null} onShow={fromCard} />

      <div ref={panel} className={styles.panel}>
        <div className={styles.tools}>
          <RoleTabs role={view.role} counts={summary} onRole={(role) => change({ role })} />
          <div className={styles.filterRow}>
            <SelectBox
              className={styles.status}
              icon={FILTER}
              label={t.status}
              text={wide ? fill(t.statusIs, { s: state ?? t.all }) : (state ?? t.status)}
              value={view.status ?? ''}
              options={[{ value: '', label: t.all }, ...STATE_CHOICES.map((s) => ({ value: s, label: stateName(s) }))]}
              onChange={(v) => change({ status: STATE_CHOICES.find((s) => s === v) ?? null })}
            />
            <MemberSearch
              text={view.text}
              q={view.q}
              placeholder={roomy ? t.searchPhWide : t.searchPh}
              onText={(text) => setView((v) => ({ ...v, text }))}
              onSearch={(q) => change({ q })}
            />
          </div>
          <SearchHelp text={view.text} />
        </div>

        {!list.items ? (
          <div className={styles.quiet}>
            {list.failed ? <LoadFailed onRetry={() => void list.load()} /> : <SkeletonList rows={5} label={messages.common.loading} />}
          </div>
        ) : shownRows.length === 0 ? (
          <div className={styles.quiet}>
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
            <p className={styles.showing}>{fill(messages.pagination.showing, { a: list.pager.from, b: list.pager.to, n: list.total })}</p>
            {wide ? (
              <MemberTable members={shownRows} onOpen={setOpen} />
            ) : (
              <MemberLines
                members={shownRows}
                onOpen={setOpen}
                third={(m) => <span className={`${styles.dot} ${styles[`${STATE_TONE[m.status]}Text`]}`}>{m.rejected ? t.rejected : t.state[m.status]}</span>}
              />
            )}
            <div className={styles.foot}>
              <ListFooter {...list.pager} />
            </div>
          </>
        )}
      </div>

      {open ? (
        <ReviewCard
          key={open.id}
          // The newest row, when a live refresh brought one while the card is open.
          member={shownRows.find((m) => m.id === open.id) ?? open}
          onClose={() => setOpen(null)}
          onDone={() => {
            setOpen(null);
            void list.load();
            void loadSummary();
          }}
        />
      ) : null}
    </div>
  );
}
