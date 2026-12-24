'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { Badge } from '../../../components/Chip';
import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { type AccountRole, initials } from '../../../lib/panel-nav';
import { flagTexts, isWaiting, joinedText, type MemberListRow, type MemberRow, stateLabel, STATE_TONE } from './member-types';
import queue from './Approvals.module.css';
import styles from './Members.module.css';
import { TickBox } from './TickBox';

export const PIN = 'M9 11a3 3 0 1 0 6 0a3 3 0 0 0-6 0M17.66 16.66l-4.25 4.24a2 2 0 0 1-2.82 0l-4.25-4.24a8 8 0 1 1 11.32 0z';
export const ALERT = 'M12 9v4M12 16v.01M10.4 3.6L2.3 17.1a1.9 1.9 0 0 0 1.6 2.9h16.2a1.9 1.9 0 0 0 1.6-2.9L13.6 3.6a1.9 1.9 0 0 0-3.2 0z';

/** Tick boxes in a list: who can be ticked, who is. */
interface Select<T> {
  can: (member: T) => boolean;
  has: (member: T) => boolean;
  toggle: (member: T) => void;
}

/** Initials, name and email: the first column of a table. */
export function MemberCell({ member }: { member: Pick<MemberListRow, 'fullName' | 'email'> }) {
  return (
    <>
      <span className={styles.avatar} aria-hidden="true">
        {initials(member.fullName)}
      </span>
      <div className={styles.whoText}>
        <p className={styles.whoName}>{member.fullName}</p>
        <p className={styles.whoMail}>{member.email}</p>
      </div>
    </>
  );
}

/**
 * Computer: one line per member; "Review" for a waiting one, "View" for the others, and the round arrow (owner, 22 Dec, in
 * place of ⋮) to the member's full page with Suspend, Block, Open again, Call and History.
 */
export function MemberTable({ members, onOpen, select }: { members: MemberListRow[]; onOpen: (member: MemberListRow) => void; select?: Select<MemberListRow> }) {
  const { messages, locale } = usePreferences();
  const t = messages.admin;
  return (
    <table className={styles.table}>
      <thead>
        <tr>
          {[t.member, t.role, t.city, t.status, t.joinedLabel, t.action].map((label) => (
            <th key={label} scope="col">
              {label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {members.map((m) => (
          <tr key={m.id} className={select?.has(m) ? styles.on : undefined}>
            <td>
              <div className={styles.who}>
                {!select ? null : select.can(m) ? (
                  <button type="button" role="checkbox" aria-checked={select.has(m)} aria-label={`${t.select}: ${m.fullName}`} className={queue.tickButton} onClick={() => select.toggle(m)}>
                    <TickBox size={20} />
                  </button>
                ) : (
                  <span className={queue.noTickSmall} />
                )}
                <MemberCell member={m} />
              </div>
            </td>
            <td>
              <span className={styles.role}>{messages.panel.role[m.role]}</span>
            </td>
            <td>{m.city ?? '—'}</td>
            <td>
              <div className={styles.states}>
                <Badge tone={STATE_TONE[m.status]} className={styles.dotted}>
                  {stateLabel(t, m, locale)}
                </Badge>
                {flagTexts(t, m.flags, true).map((text) => (
                  <span key={text} className={styles.flag}>
                    <Icon path={ALERT} size={13} />
                    {text}
                  </span>
                ))}
              </div>
            </td>
            <td className={styles.joined}>{joinedText(t, m.createdAt)}</td>
            <td>
              <div className={styles.actions}>
                <button
                  type="button"
                  className={isWaiting(m) ? `${styles.open} ${styles.review}` : styles.open}
                  aria-label={`${isWaiting(m) ? t.review : t.view}: ${m.fullName}`}
                  onClick={() => onOpen(m)}
                >
                  {isWaiting(m) ? t.review : t.view}
                </button>
                <Link href={`/app/members/${m.id}`} prefetch={false} className={`${styles.go} ${styles.goSmall}`} aria-label={`${t.fullDetails}: ${m.fullName}`}>
                  <Icon path={ICON.chevronRight} size={16} strokeWidth={2.4} />
                </Link>
              </div>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** The second line of a member on a phone: role as a pill, city with its pin. */
export function RoleAndCity({ role, city }: { role: AccountRole; city: string | null }) {
  const { messages } = usePreferences();
  return (
    <span className={styles.lineSub}>
      <span className={styles.lineRole}>{messages.panel.role[role]}</span>
      {city ? (
        <span className={styles.lineCity}>
          <Icon path={PIN} size={16} />
          <span>{city}</span>
        </span>
      ) : null}
    </span>
  );
}

/** One member of the phone list: initials, name, role and city, and a third line (state or warning). */
function LineText({ member, third }: { member: MemberRow; third: ReactNode }) {
  return (
    <>
      <span className={`${styles.avatar} ${styles.square}`} aria-hidden="true">
        {initials(member.fullName)}
      </span>
      <span className={styles.whoText}>
        <span className={styles.lineName}>{member.fullName}</span>
        <RoleAndCity role={member.role} city={member.city} />
        {third}
      </span>
    </>
  );
}

/**
 * Phone: all members as lines of ONE card (owner, 22 Dec; design-reference/superadmin-approvals), only the needed things.
 * The whole line is the button. With `select` a line is a tick box instead; a member who cannot be ticked has none.
 */
export function MemberLines<T extends MemberRow>({
  members,
  third,
  onOpen,
  select,
}: {
  members: T[];
  third: (member: T) => ReactNode;
  onOpen: (member: T) => void;
  select?: Select<T>;
}) {
  return (
    <ul className={styles.lines}>
      {members.map((m) => (
        <li key={m.id}>
          {!select ? (
            <button type="button" className={styles.line} onClick={() => onOpen(m)}>
              <LineText member={m} third={third(m)} />
              <span className={styles.go}>
                <Icon path={ICON.chevronRight} size={18} strokeWidth={2.4} />
              </span>
            </button>
          ) : select.can(m) ? (
            <button type="button" role="checkbox" aria-checked={select.has(m)} className={`${styles.line} ${styles.pick}`} onClick={() => select.toggle(m)}>
              <TickBox />
              <LineText member={m} third={third(m)} />
            </button>
          ) : (
            <div className={styles.line}>
              <span className={styles.noTick} />
              <LineText member={m} third={third(m)} />
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
