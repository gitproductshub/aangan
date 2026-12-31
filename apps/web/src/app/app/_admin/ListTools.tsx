'use client';

import { useEffect } from 'react';
import { cleanPhoneInput, isIndianMobile, LIMITS } from '@aangan/validation';
import { FieldBox } from '../../../components/FieldBox';
import { Icon, ICON } from '../../../components/icons';
import { useMessages } from '../../../components/PreferencesProvider';
import { SEARCH } from '../../../lib/page-icons';
import { MEMBER_ROLES, type MemberRole } from './member-types';
import styles from './Members.module.css';

export const FILTER = 'M4 6h16M7 12h10M10 18h4';
const isNumber = (text: string) => /^[+\d\s-]+$/.test(text.trim());
/** What is really searched: 2+ letters; a number only when all 10 digits are there (part of a phone cannot be found), or `paper`: the number on an agreement, a bill or a payment; `book`: a broker's own customers, also by a part of the number. */
function searchFor(text: string, paper = false, book = false): string {
  const q = text.trim();
  if (book) return !isNumber(q) || q.replace(/\D/g, '').length >= 4 ? q : '';
  // The number of an agreement or a bill, or the 12 digits of a UTR: as they are, never cut to a phone number.
  if (paper && (/^\d{1,6}$/.test(q) || (isNumber(q) && q.replace(/\D/g, '').length > LIMITS.phone))) return q;
  if (isNumber(q)) return isIndianMobile(cleanPhoneInput(q)) ? cleanPhoneInput(q) : '';
  return q.length >= 2 ? q : '';
}

/** Search box of a member list. The search starts by itself a moment after the last letter. */
export function MemberSearch({
  text,
  q,
  placeholder,
  className,
  autoFocus,
  label,
  paper,
  book,
  onText,
  onSearch,
}: {
  text: string;
  q: string;
  placeholder: string;
  className?: string;
  autoFocus?: boolean;
  /** For a screen reader; "Search members" when left out. */
  label?: string;
  /** A short number is searched too: that of an agreement. */
  paper?: boolean;
  book?: boolean;
  onText: (text: string) => void;
  onSearch: (q: string) => void;
}) {
  const t = useMessages().admin;
  useEffect(() => {
    const next = searchFor(text, paper, book);
    if (next === q) return;
    const id = window.setTimeout(() => onSearch(next), 350);
    return () => window.clearTimeout(id);
    // onSearch only writes state.
  }, [text, q]);
  return (
    <FieldBox className={[styles.search, className].filter(Boolean).join(' ')}>
      <Icon path={SEARCH} size={17} />
      <input
        type="search"
        aria-label={label ?? t.search}
        aria-describedby={book ? undefined : 'member-search-help'}
        placeholder={placeholder}
        value={text}
        maxLength={LIMITS.search}
        autoComplete="off"
        enterKeyHint="search"
        autoFocus={autoFocus}
        onChange={(e) => onText(e.target.value)}
      />
    </FieldBox>
  );
}

/** Only while a phone number is half typed: part of a number finds nothing. */
export function SearchHelp({ text, paper }: { text: string; paper?: boolean }) {
  const t = useMessages().admin;
  return (
    <p id="member-search-help" className={styles.help} aria-live="polite">
      {isNumber(text) && !searchFor(text, paper) ? t.searchHelp : ''}
    </p>
  );
}

/** All, Customer, Broker ... with how many there are. */
export function RoleTabs({ role, counts, onRole }: { role: MemberRole | null; counts: { total: number; roles: Record<MemberRole, number> } | null; onRole: (role: MemberRole | null) => void }) {
  const messages = useMessages();
  const tab = (value: MemberRole | null, label: string, count: number | undefined) => (
    <button key={label} type="button" aria-pressed={role === value} className={styles.tab} onClick={() => onRole(value)}>
      {label}
      {count === undefined ? null : <span className={styles.tabCount}>{count}</span>}
    </button>
  );
  return (
    <div role="group" aria-label={messages.admin.role} className={styles.tabs}>
      {tab(null, messages.admin.all, counts?.total)}
      {MEMBER_ROLES.map((r) => tab(r, messages.panel.role[r], counts?.roles[r]))}
    </div>
  );
}

/** "Late only x": the list came from the to-do card of Home with only what waits a day or longer; a tap shows all. */
export function LateChip({ onClear }: { onClear: () => void }) {
  const m = useMessages();
  return (
    <button type="button" className={`${styles.cityFilter} ${styles.lateFilter}`} aria-label={`${m.admin.clear}: ${m.dash.lateOnly}`} onClick={onClear}>
      {m.dash.lateOnly}
      <Icon path={ICON.close} size={14} strokeWidth={2.4} />
    </button>
  );
}
