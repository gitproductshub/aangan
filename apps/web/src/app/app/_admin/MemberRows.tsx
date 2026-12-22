'use client';

import { Badge } from '../../../components/Chip';
import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { initials } from '../../../lib/panel-nav';
import type { MemberAction } from './ActionDialog';
import { flagTexts, isWaiting, joinedText, type MemberListRow, stateLabel, STATE_TONE } from './member-types';
import { MemberMenu } from './MemberMenu';
import styles from './Members.module.css';

export const PIN = 'M9 11a3 3 0 1 0 6 0a3 3 0 0 0-6 0M17.66 16.66l-4.25 4.24a2 2 0 0 1-2.82 0l-4.25-4.24a8 8 0 1 1 11.32 0z';
export const ALERT = 'M12 9v4M12 16v.01M10.4 3.6L2.3 17.1a1.9 1.9 0 0 0 1.6 2.9h16.2a1.9 1.9 0 0 0 1.6-2.9L13.6 3.6a1.9 1.9 0 0 0-3.2 0z';

/** Computer: one line per member; "Review" for a waiting one, "View" for the others, and ⋮ with the account actions. */
export function MemberTable({
  members,
  onOpen,
  onAction,
}: {
  members: MemberListRow[];
  onOpen: (member: MemberListRow) => void;
  onAction: (member: MemberListRow, action: MemberAction) => void;
}) {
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
          <tr key={m.id}>
            <td>
              <div className={styles.who}>
                <span className={styles.avatar} aria-hidden="true">
                  {initials(m.fullName)}
                </span>
                <div className={styles.whoText}>
                  <p className={styles.whoName}>{m.fullName}</p>
                  <p className={styles.whoMail}>{m.emailMasked ?? '—'}</p>
                </div>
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
            <td className={styles.joined}>{joinedText(t, m.createdAt, locale)}</td>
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
                <MemberMenu member={m} onAction={(action) => onAction(m, action)} />
              </div>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Phone: one card per member with only the needed things (name, state, role, city). The whole card is the button. */
export function MemberCards({ members, onOpen }: { members: MemberListRow[]; onOpen: (member: MemberListRow) => void }) {
  const { messages } = usePreferences();
  const t = messages.admin;
  return (
    <ul className={styles.cards}>
      {members.map((m) => (
        <li key={m.id}>
          <button type="button" className={styles.card} onClick={() => onOpen(m)}>
            <span className={styles.cardTop}>
              <span className={`${styles.avatar} ${styles.square}`} aria-hidden="true">
                {initials(m.fullName)}
              </span>
              <span className={styles.whoText}>
                <span className={styles.cardName}>{m.fullName}</span>
                <span className={`${styles.dot} ${styles[`${STATE_TONE[m.status]}Text`]}`}>{m.rejected ? t.rejected : t.state[m.status]}</span>
              </span>
              <span className={styles.go}>
                <Icon path={ICON.chevronRight} size={20} strokeWidth={2.4} />
              </span>
            </span>
            <span className={styles.cardFoot}>
              <span className={styles.cardRole}>{messages.panel.role[m.role]}</span>
              {m.city ? (
                <span className={styles.cardCity}>
                  <Icon path={PIN} size={16} />
                  <span>{m.city}</span>
                </span>
              ) : null}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
