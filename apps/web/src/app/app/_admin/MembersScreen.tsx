'use client';

import { useEffect, useState } from 'react';
import { cleanPhoneInput, isIndianMobile, LIMITS } from '@aangan/validation';
import { Button } from '../../../components/Button';
import { Card } from '../../../components/Card';
import { Chip } from '../../../components/Chip';
import { EmptyState } from '../../../components/EmptyState';
import { CursorPagination } from '../../../components/Pagination';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { TextField } from '../../../components/TextField';
import { fill } from '../../../i18n/config';
import type { AccountStatus } from '../../../lib/panel-nav';
import { useMember } from '../member-context';
import styles from './Admin.module.css';
import { LoadFailed } from './LoadFailed';
import { MEMBER_ROLES, MEMBER_STATES, type MemberRole, type MemberRow } from './member-types';
import { MemberRowLink } from './MemberRowLink';
import { useCursorList } from './useCursorList';

interface View {
  role: MemberRole | null;
  status: AccountStatus | null;
  text: string;
  q: string;
  cursors: string[];
}
const EMPTY: View = { role: null, status: null, text: '', q: '', cursors: [] };
/** Filters and page stay while the admin opens a member and comes back (this tab, this login only). */
let kept: { adminId: string; view: View } | null = null;

/** What is really searched: 2+ letters; a number only when all 10 digits are there (part of a phone cannot be found). */
function searchFor(text: string): string {
  const q = text.trim();
  if (/^[+\d\s-]+$/.test(q)) return isIndianMobile(cleanPhoneInput(q)) ? cleanPhoneInput(q) : '';
  return q.length >= 2 ? q : '';
}

/** Super Admin > Members (P1 Members): search, role and status filters, newest first, 20 on a page. */
export function MembersScreen() {
  const { messages } = usePreferences();
  const t = messages.admin;
  const adminId = useMember().id;
  const [view, setView] = useState<View>(() => (kept?.adminId === adminId ? kept.view : EMPTY));
  useEffect(() => {
    kept = { adminId, view };
  }, [adminId, view]);
  const change = (next: Partial<View>) => setView((v) => ({ ...v, cursors: [], ...next }));

  // Search starts by itself a moment after the last letter.
  useEffect(() => {
    const q = searchFor(view.text);
    if (q === view.q) return;
    const id = window.setTimeout(() => setView((v) => ({ ...v, q, cursors: [] })), 350);
    return () => window.clearTimeout(id);
  }, [view.text, view.q]);

  const params = new URLSearchParams();
  if (view.role) params.set('role', view.role);
  if (view.status) params.set('status', view.status);
  if (view.q) params.set('q', view.q);
  const query = params.toString();
  const list = useCursorList<MemberRow>(`/admin/members${query ? `?${query}` : ''}`, view.cursors, (cursors) => change({ cursors }));

  const chips = <T extends string>(label: string, all: T[], value: T | null, name: (v: T) => string, pick: (v: T | null) => void) => (
    <div role="group" aria-label={label} className={styles.chips}>
      <Chip selected={value === null} onClick={() => pick(null)}>
        {t.all}
      </Chip>
      {all.map((v) => (
        <Chip key={v} selected={value === v} onClick={() => pick(value === v ? null : v)}>
          {name(v)}
        </Chip>
      ))}
    </div>
  );

  return (
    <div className={styles.page}>
      <TextField
        type="search"
        label={t.search}
        placeholder={t.searchPh}
        help={t.searchHelp}
        value={view.text}
        maxLength={LIMITS.search}
        autoComplete="off"
        enterKeyHint="search"
        onChange={(e) => {
          const text = e.target.value;
          setView((v) => ({ ...v, text }));
        }}
      />
      {chips(t.role, MEMBER_ROLES, view.role, (r) => messages.panel.role[r], (role) => change({ role }))}
      {chips(t.status, MEMBER_STATES, view.status, (s) => t.state[s], (status) => change({ status }))}

      {!list.data ? (
        list.failed ? <LoadFailed onRetry={() => void list.load()} /> : <SkeletonList rows={5} label={messages.common.loading} />
      ) : list.data.items.length === 0 ? (
        <EmptyState
          title={t.noneTitle}
          sub={t.noneSub}
          action={
            <Button size="md" onClick={() => setView(EMPTY)}>
              {t.clear}
            </Button>
          }
        />
      ) : (
        <>
          {list.count !== null ? <p className={styles.count}>{fill(t.count, { n: list.count })}</p> : null}
          <Card padded={false} className={styles.list}>
            {list.data.items.map((m) => (
              <MemberRowLink key={m.id} member={m} />
            ))}
          </Card>
          <CursorPagination {...list.pager} />
        </>
      )}
    </div>
  );
}
