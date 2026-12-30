'use client';

import { CUSTOMER_KINDS } from '@aangan/validation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '../../../components/Button';
import { EmptyState } from '../../../components/EmptyState';
import { Icon, ICON } from '../../../components/icons';
import { ListFooter } from '../../../components/ListFooter';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SelectBox } from '../../../components/SelectBox';
import { SkeletonList } from '../../../components/Skeleton';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { useMedia } from '../../../lib/useMedia';
import { useMember } from '../member-context';
import queue from './Approvals.module.css';
import { PICK } from './ApprovalsPhone';
import { FILTER, MemberSearch, RoleTabs, SearchHelp } from './ListTools';
import { LoadFailed } from '../../../components/LoadFailed';
import { type MemberListRow, type MemberRow, type MembersSummary, STATE_FILTERS, stateLabel, STATE_TONE, type StateFilter } from './member-types';
import { AddButton } from './ControlTable';
import { AddMember } from './MemberForm';
import { MemberLines, MemberTable, PIN } from './MemberRows';
import { keepMembers, keptMembers, type MembersStart, type MembersView, NO_FILTER } from './members-kept';
import styles from './Members.module.css';
import { MembersTop } from './MembersTop';
import { ReviewCard } from './ReviewCard';
import { TickBox } from './TickBox';
import { TogetherDialog } from './TogetherDialog';
import { useTicked } from './useApprovals';
import { FIRST, useList } from './useList';
import { useRefresh } from './useRefresh';

/** A closed account cannot be changed any more. */
const canChange = (m: MemberRow) => m.status !== 'CLOSED';

/**
 * Super Admin > Members (P1 Members, V5-33; design-reference/superadmin-members): four cards, the orange strip when
 * someone waits, role tabs, status filter and search; a table on a computer, all members as lines of one card on a phone.
 * "Select" gives tick boxes for bulk actions (Phase 2.2); until then the screen is as in the photos.
 */
export function MembersScreen({ start }: { start: MembersStart }) {
  const { messages, locale } = usePreferences();
  const t = messages.admin;
  const adminId = useMember().id;
  const wide = useMedia('(min-width: 1200px)');
  const roomy = useMedia('(min-width: 1400px)');
  const [view, setView] = useState<MembersView>(() => keptMembers(adminId, start));
  const [summary, setSummary] = useState<MembersSummary | null>(null);
  const [open, setOpen] = useState<MemberListRow | null>(null);
  useEffect(() => {
    keepMembers(adminId, start.from, view);
  }, [adminId, start.from, view]);
  const change = (next: Partial<MembersView>) => setView((v) => ({ ...v, place: FIRST, ...next }));

  const loadSummary = useCallback(async () => {
    const res = await api<MembersSummary>('/admin/members/summary');
    if (res.ok) setSummary(res.data);
  }, []);
  useRefresh(loadSummary);

  const params = new URLSearchParams();
  if (view.role) params.set('role', view.role);
  if (view.status) params.set('status', view.status);
  if (view.city) params.set('city', view.city);
  if (view.kind) params.set('kind', view.kind);
  if (view.q) params.set('q', view.q);
  const query = params.toString();
  const list = useList<MemberListRow>(`/admin/members${query ? `?${query}` : ''}`, view.place, (place) => setView((v) => ({ ...v, place })));

  const stateName = (s: StateFilter) => (s === 'HELD' ? t.held : t.state[s]);
  const state = view.status ? stateName(view.status) : null;
  // A card shows its members in the list below: every other filter is off, so the list has as many as the card says.
  const panel = useRef<HTMLDivElement>(null);
  const fromCard = (status: StateFilter | null) => {
    setView({ ...NO_FILTER, status });
    if (!wide) panel.current?.scrollIntoView({ behavior: 'smooth' });
  };
  const noFilter = !view.role && !view.text && !view.city;
  const shownRows = list.items ?? [];
  const [picking, setPicking] = useState(false);
  const [deciding, setDeciding] = useState(false);
  const [adding, setAdding] = useState(false);
  const tick = useTicked(shownRows, canChange);
  const selecting = picking && tick.ready.length > 0;
  const stop = () => {
    setPicking(false);
    setDeciding(false);
    tick.clear();
  };
  const pickButton = tick.ready.length > 0 && !selecting ? (
    <button type="button" className={`${queue.link} ${wide ? queue.pickButton : ''}`} onClick={() => setPicking(true)}>
      <Icon path={PICK} size={18} />
      {t.select}
    </button>
  ) : null;

  return (
    <div className={styles.page}>
      <MembersTop summary={summary} shown={noFilter ? view.status : null} onShow={fromCard} />

      <div ref={panel} className={styles.panel}>
        <div className={styles.tools}>
          <RoleTabs role={view.role} counts={summary} onRole={(role) => change({ role, kind: null })} />
          <div className={styles.filterRow}>
            <SelectBox
              className={styles.status}
              icon={FILTER}
              label={t.status}
              text={wide ? fill(t.statusIs, { s: state ?? t.all }) : (state ?? t.status)}
              value={view.status ?? ''}
              options={[{ value: '', label: t.all }, ...STATE_FILTERS.map((s) => ({ value: s, label: stateName(s) }))]}
              onChange={(v) => change({ status: STATE_FILTERS.find((s) => s === v) ?? null })}
            />
            {wide ? pickButton : null}
            <MemberSearch
              text={view.text}
              q={view.q}
              placeholder={roomy ? t.searchPhWide : t.searchPh}
              onText={(text) => setView((v) => ({ ...v, text }))}
              onSearch={(q) => change({ q })}
            />
            {wide ? <AddButton text={messages.memberControl.add} onClick={() => setAdding(true)} /> : null}
          </div>
          <SearchHelp text={view.text} />
          {view.role === 'CUSTOMER' ? (
            <SelectBox
              className={styles.kind}
              label={messages.customer.kindLabel}
              text={`${messages.customer.kindLabel}: ${view.kind ? messages.customer.kindNames[view.kind] : t.all}`}
              value={view.kind ?? ''}
              options={[{ value: '', label: t.all }, ...CUSTOMER_KINDS.map((k) => ({ value: k, label: messages.customer.kindNames[k] }))]}
              onChange={(v) => change({ kind: CUSTOMER_KINDS.find((k) => k === v) ?? null })}
            />
          ) : null}
          {view.city ? (
            <button type="button" className={styles.cityFilter} aria-label={`${t.clear}: ${view.city}`} onClick={() => change({ city: null })}>
              <Icon path={PIN} size={15} />
              {view.city}
              <Icon path={ICON.close} size={14} strokeWidth={2.4} />
            </button>
          ) : null}
        </div>

        {!list.items ? (
          <div className={styles.quiet}>
            {list.failed ? <LoadFailed onRetry={() => void list.load()} /> : <SkeletonList rows={5} label={messages.common.loading} />}
          </div>
        ) : shownRows.length === 0 ? (
          <div className={styles.quiet}>
            <EmptyState
              title={t.noneTitle}
              sub={noFilter && !view.status ? undefined : t.noneSub}
              action={
                // A new Aangan has no member yet: then this is what to do, on a phone too.
                noFilter && !view.status ? (
                  <Button size="md" onClick={() => setAdding(true)}>
                    {messages.memberControl.add}
                  </Button>
                ) : (
                  <Button size="md" onClick={() => setView(NO_FILTER)}>
                    {t.clear}
                  </Button>
                )
              }
            />
          </div>
        ) : (
          <>
            {selecting ? (
              <div className={queue.bar}>
                <button type="button" role="checkbox" aria-checked={tick.state} className={queue.all} onClick={tick.toggleAll}>
                  <TickBox size={wide ? 20 : 24} />
                  {t.selectAll}
                </button>
                <button type="button" className={queue.link} onClick={stop}>
                  {messages.common.cancel}
                </button>
              </div>
            ) : wide ? null : (
              <div className={queue.bar}>
                <p className={queue.showing}>{fill(messages.pagination.showing, { a: list.pager.from, b: list.pager.to, n: list.total })}</p>
                {pickButton}
                <AddButton text={messages.listingHelp.add} label={messages.memberControl.add} onClick={() => setAdding(true)} />
              </div>
            )}
            {wide ? (
              <MemberTable members={shownRows} onOpen={setOpen} select={selecting ? tick : undefined} />
            ) : (
              <MemberLines
                members={shownRows}
                onOpen={setOpen}
                select={selecting ? tick : undefined}
                third={(m) => <span className={`${styles.dot} ${styles[`${STATE_TONE[m.status]}Text`]}`}>{m.rejected ? t.rejected : m.suspendedUntil ? stateLabel(t, m, locale) : t.state[m.status]}</span>}
              />
            )}
            {selecting ? (
              <div className={queue.approveBar}>
                <span aria-live="polite">{fill(t.selected, { n: tick.ticked.length })}</span>
                <Button size="md" className={queue.approveSelected} disabled={tick.ticked.length === 0} onClick={() => setDeciding(true)}>
                  {t.chooseAction}
                </Button>
              </div>
            ) : (
              <div className={styles.foot}>
                <ListFooter {...list.pager} />
              </div>
            )}
          </>
        )}
      </div>

      {adding ? (
        <AddMember
          onClose={() => setAdding(false)}
          onDone={() => {
            setAdding(false);
            void list.load();
            void loadSummary();
          }}
        />
      ) : null}
      {deciding && tick.ticked.length > 0 ? (
        <TogetherDialog
          members={tick.ticked}
          onClose={() => setDeciding(false)}
          onDone={() => {
            stop();
            void list.load();
            void loadSummary();
          }}
        />
      ) : null}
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
