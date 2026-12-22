'use client';

import { useCallback, useEffect, useState } from 'react';
import { cleanPhoneInput, isIndianMobile, LIMITS } from '@aangan/validation';
import { Button } from '../../../components/Button';
import { EmptyState } from '../../../components/EmptyState';
import { FieldBox } from '../../../components/FieldBox';
import { Icon } from '../../../components/icons';
import { ListFooter } from '../../../components/ListFooter';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SelectBox } from '../../../components/SelectBox';
import { SkeletonList } from '../../../components/Skeleton';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import type { AccountStatus } from '../../../lib/panel-nav';
import { useMedia } from '../../../lib/useMedia';
import { useMember } from '../member-context';
import type { MemberAction } from './ActionDialog';
import { LoadFailed } from './LoadFailed';
import { MEMBER_ROLES, MEMBER_STATES, type MemberListRow, type MemberRole, type MembersSummary } from './member-types';
import { MemberCards, MemberTable } from './MemberRows';
import styles from './Members.module.css';
import { MembersTop } from './MembersTop';
import { ReviewCard } from './ReviewCard';
import { FIRST, type Place, useList } from './useList';
import { useRefresh } from './useRefresh';

const FILTER = 'M4 6h16M7 12h10M10 18h4';
const SEARCH = 'M3 10a7 7 0 1 0 14 0a7 7 0 1 0-14 0M21 21l-6-6';

interface View {
  role: MemberRole | null;
  status: AccountStatus | null;
  text: string;
  q: string;
  place: Place;
}
const EMPTY: View = { role: null, status: null, text: '', q: '', place: FIRST };
/** Filters and page stay while the admin opens a member and comes back (this tab, this login only). */
let kept: { adminId: string; view: View } | null = null;

const isNumber = (text: string) => /^[+\d\s-]+$/.test(text.trim());
/** What is really searched: 2+ letters; a number only when all 10 digits are there (part of a phone cannot be found). */
function searchFor(text: string): string {
  const q = text.trim();
  if (isNumber(q)) return isIndianMobile(cleanPhoneInput(q)) ? cleanPhoneInput(q) : '';
  return q.length >= 2 ? q : '';
}

/**
 * Super Admin > Members (P1 Members, V5-33; design-reference/superadmin-members): four cards, the orange strip when
 * someone waits, role tabs, status filter and search; a table on a computer, one card per member on a phone.
 */
export function MembersScreen() {
  const { messages } = usePreferences();
  const t = messages.admin;
  const adminId = useMember().id;
  const wide = useMedia('(min-width: 1200px)');
  const roomy = useMedia('(min-width: 1400px)');
  const [view, setView] = useState<View>(() => (kept?.adminId === adminId ? kept.view : EMPTY));
  const [summary, setSummary] = useState<MembersSummary | null>(null);
  const [open, setOpen] = useState<{ member: MemberListRow; action: MemberAction | null } | null>(null);
  useEffect(() => {
    kept = { adminId, view };
  }, [adminId, view]);
  const change = (next: Partial<View>) => setView((v) => ({ ...v, place: FIRST, ...next }));

  // Search starts by itself a moment after the last letter.
  useEffect(() => {
    const q = searchFor(view.text);
    if (q === view.q) return;
    const id = window.setTimeout(() => setView((v) => ({ ...v, q, place: FIRST })), 350);
    return () => window.clearTimeout(id);
  }, [view.text, view.q]);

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

  const tab = (role: MemberRole | null, label: string, count: number | undefined) => (
    <button key={label} type="button" aria-pressed={view.role === role} className={styles.tab} onClick={() => change({ role })}>
      {label}
      {count === undefined ? null : <span className={styles.tabCount}>{count}</span>}
    </button>
  );
  const state = view.status ? t.state[view.status] : null;
  const shownRows = list.items ?? [];

  return (
    <div className={styles.page}>
      <MembersTop summary={summary} />

      <div className={styles.panel}>
        <div className={styles.tools}>
          <div role="group" aria-label={t.role} className={styles.tabs}>
            {tab(null, t.all, summary?.total)}
            {MEMBER_ROLES.map((r) => tab(r, messages.panel.role[r], summary?.roles[r]))}
          </div>
          <div className={styles.filterRow}>
            <SelectBox
              className={styles.status}
              icon={FILTER}
              label={t.status}
              text={wide ? fill(t.statusIs, { s: state ?? t.all }) : (state ?? t.status)}
              value={view.status ?? ''}
              options={[{ value: '', label: t.all }, ...MEMBER_STATES.map((s) => ({ value: s, label: t.state[s] }))]}
              onChange={(v) => change({ status: MEMBER_STATES.find((s) => s === v) ?? null })}
            />
            <FieldBox className={styles.search}>
              <Icon path={SEARCH} size={17} />
              <input
                type="search"
                aria-label={t.search}
                aria-describedby="member-search-help"
                placeholder={roomy ? t.searchPhWide : t.searchPh}
                value={view.text}
                maxLength={LIMITS.search}
                autoComplete="off"
                enterKeyHint="search"
                onChange={(e) => {
                  const text = e.target.value;
                  setView((v) => ({ ...v, text }));
                }}
              />
            </FieldBox>
          </div>
          {/* Only while a phone number is half typed: part of a number finds nothing. */}
          <p id="member-search-help" className={styles.help} aria-live="polite">
            {isNumber(view.text) && !searchFor(view.text) ? t.searchHelp : ''}
          </p>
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
              <MemberTable members={shownRows} onOpen={(member) => setOpen({ member, action: null })} onAction={(member, action) => setOpen({ member, action })} />
            ) : (
              <MemberCards members={shownRows} onOpen={(member) => setOpen({ member, action: null })} />
            )}
            <div className={styles.foot}>
              <ListFooter {...list.pager} />
            </div>
          </>
        )}
      </div>

      {open ? (
        <ReviewCard
          key={open.member.id}
          // The newest row, when a live refresh brought one while the card is open.
          member={shownRows.find((m) => m.id === open.member.id) ?? open.member}
          action={open.action}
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
