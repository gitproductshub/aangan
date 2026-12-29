'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Badge } from '../../../components/Chip';
import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { fill } from '../../../i18n/config';
import { dateText, timeText } from '../../../lib/date';
import { initials, SECTION_ICON } from '../../../lib/panel-nav';
import { actionText } from './audit-text';
import type { AuditRow } from './control-types';
import { CityCell, TICK } from './ControlTable';
import styles from './Dashboard.module.css';
import type { DashboardData } from './dashboard-types';
import { DashCard, FootLink, Seg, ViewAll, Where } from './DashParts';
import { HOURGLASS } from './DemoMembers';
import { MemberCell } from './MemberRows';
import { joinedText, MEMBER_ROLES, type MemberListRow, STATE_TONE, whenText } from './member-types';
import members from './Members.module.css';
import { PERSON, STOP } from './MembersTop';
import { PHONE, SHIELD } from './TodoList';

const LOG = '/app/settings/activity';

/** The small round mark on the initials: what kind of change it was. */
function markOf(action: string): { icon: string; tone: string | undefined } {
  if (/reject|refuse|remove|suspend|block|locked|delete|close|merge|demo_end|invite_end/.test(action)) return { icon: STOP, tone: styles.markBad };
  if (/rera|shop_/.test(action)) return { icon: SHIELD, tone: styles.markOk };
  if (/phone/.test(action)) return { icon: PHONE, tone: styles.markInfo };
  if (/demo/.test(action)) return { icon: HOURGLASS, tone: styles.markInfo };
  if (/approve|activate|restore|open|hold_over|back|free/.test(action)) return { icon: TICK, tone: styles.markOk };
  if (/register|_add|profile|staff|team/.test(action)) return { icon: PERSON, tone: styles.markInfo };
  return { icon: SECTION_ICON.settings, tone: styles.markInfo };
}

function Changes({ rows }: { rows: AuditRow[] }) {
  const { messages } = usePreferences();
  return (
    <ul className={styles.changes}>
      {rows.map((r) => {
        const mark = markOf(r.action);
        // A member's own page; everything else stands in the full log.
        const about = [r.on, r.by].find((p) => p && (MEMBER_ROLES as string[]).includes(p.role));
        const by = r.by?.fullName ?? messages.activity.self;
        return (
          <li key={r.id}>
            <Link href={about ? `/app/members/${about.id}` : LOG} prefetch={false} className={styles.change}>
              <span className={`${styles.face} ${styles.faceSmall}`} aria-hidden="true">
                {r.by ? initials(by) : 'A'}
                <span className={`${styles.mark} ${mark.tone}`}>
                  <Icon path={mark.icon} size={10} strokeWidth={2.6} />
                </span>
              </span>
              <span className={styles.changeText}>
                <span className={styles.changeWhat}>
                  {actionText(messages, r.action)}
                  {r.on ? (
                    <>
                      : <b>{r.on.fullName}</b>
                    </>
                  ) : null}
                </span>
                <span className={styles.changeBy}>
                  {by} · {whenText(messages.admin, r.at)}
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** Computer: "Who changed what" as its own card. */
export function DashChanges({ data }: { data: DashboardData | null }) {
  const { messages } = usePreferences();
  const t = messages.dash;
  return (
    <DashCard third title={messages.activity.title} sub={fill(t.latest, { n: data?.changes.length ?? '–' })} side={<ViewAll href={LOG} text={t.viewAll} label={t.allChanges} />}>
      {!data ? <SkeletonList rows={4} label={messages.common.loading} /> : data.changes.length > 0 ? <Changes rows={data.changes} /> : <p className={styles.none}>{messages.activity.none}</p>}
    </DashCard>
  );
}

function StateOf({ member }: { member: MemberListRow }) {
  const t = usePreferences().messages.admin;
  return (
    <Badge tone={STATE_TONE[member.status]} className={styles.state}>
      {member.rejected ? t.rejected : t.state[member.status]}
    </Badge>
  );
}

/** Computer: the newest members as a table. */
export function DashNewest({ data }: { data: DashboardData | null }) {
  const { messages } = usePreferences();
  const t = messages.dash;
  const a = messages.admin;
  return (
    <section className={`${styles.card} ${styles.tableCard}`}>
      <div className={styles.tableHead}>
        <h2 className={styles.title}>{t.newest}</h2>
        <ViewAll href="/app/members?all=1" text={t.viewAll} label={t.allMembers} />
      </div>
      {!data ? (
        <SkeletonList rows={5} label={messages.common.loading} />
      ) : data.newest.length === 0 ? (
        <p className={styles.none}>{t.noMembers}</p>
      ) : (
        <table className={styles.table}>
          <thead>
            <tr>
              {[a.member, a.role, a.city, a.status, a.joinedLabel, a.action].map((label) => (
                <th key={label} scope="col">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.newest.map((m) => {
              const joined = joinedText(a, m.createdAt);
              return (
                <tr key={m.id}>
                  <td>
                    <div className={members.who}>
                      <MemberCell member={m} />
                    </div>
                  </td>
                  <td>
                    <span className={styles.role}>{messages.panel.role[m.role]}</span>
                  </td>
                  <td>
                    <CityCell city={m.city} />
                  </td>
                  <td>
                    <StateOf member={m} />
                  </td>
                  <td className={styles.joined}>{joined === dateText(m.createdAt) ? `${joined}, ${timeText(m.createdAt)}` : joined}</td>
                  <td>
                    <Link href={`/app/members/${m.id}`} prefetch={false} className={`${styles.view} ${styles.rowLink}`} aria-label={`${a.view}: ${m.fullName}`}>
                      {a.view}
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}

/** Phone: both lists in one card with two tabs. */
export function DashLatest({ data }: { data: DashboardData | null }) {
  const { messages } = usePreferences();
  const t = messages.dash;
  const [tab, setTab] = useState<'newest' | 'changes'>('newest');
  return (
    <DashCard>
      <Seg
        full
        label={t.newest}
        value={tab}
        onChange={setTab}
        options={[
          { value: 'newest', label: t.newest },
          { value: 'changes', label: messages.activity.title },
        ]}
      />
      {!data ? (
        <SkeletonList rows={5} label={messages.common.loading} />
      ) : tab === 'changes' ? (
        data.changes.length > 0 ? <Changes rows={data.changes} /> : <p className={styles.none}>{messages.activity.none}</p>
      ) : data.newest.length === 0 ? (
        <p className={styles.none}>{t.noMembers}</p>
      ) : (
        <ul className={styles.lines}>
          {data.newest.map((m) => (
            <li key={m.id}>
              <Link href={`/app/members/${m.id}`} prefetch={false} className={styles.line}>
                <span className={styles.face} aria-hidden="true">
                  {initials(m.fullName)}
                </span>
                <span className={styles.lineText}>
                  <span className={styles.nameRow}>
                    <span className={styles.lineName}>{m.fullName}</span>
                    <StateOf member={m} />
                  </span>
                  <Where role={m.role} city={m.city} />
                </span>
                <span className={styles.arrow}>
                  <Icon path={ICON.chevronRight} size={17} strokeWidth={2.2} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {tab === 'newest' ? <FootLink href="/app/members?all=1" text={t.allMembers} /> : <FootLink href={LOG} text={t.allChanges} />}
    </DashCard>
  );
}
