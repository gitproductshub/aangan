'use client';

import type { ReactNode } from 'react';
import { usePreferences } from '../../../components/PreferencesProvider';
import { dateText } from '../../../lib/date';
import { initials } from '../../../lib/panel-nav';
import styles from './Control.module.css';
import type { TeamRow } from './control-types';
import { ControlLines } from './ControlLines';
import lines from './ControlLines.module.css';
import { Fact, InfoCard, StateLine } from './InfoCard';
import { whenText } from './member-types';
import members from './Members.module.css';
import { PERSON } from './MembersTop';
import type { useList } from './useList';

/** Phone: people of the Aangan team as lines (Super Admins, Staff), and the one who was tapped in the card; a computer has <PeopleTable>. */
export function PersonLines({
  list,
  add,
  empty,
  role,
  shown,
  onShow,
  button,
}: {
  list: ReturnType<typeof useList<TeamRow>>;
  add: ReactNode;
  empty: { title: string; sub?: string };
  role?: (person: TeamRow) => string;
  /** The person in the card; null while a question about them is open. */
  shown: TeamRow | null;
  onShow: (person: TeamRow | null) => void;
  /** What can be done with this person. */
  button: (person: TeamRow) => ReactNode;
}) {
  const { messages } = usePreferences();
  const t = messages.team;
  const a = messages.admin;
  const access = (p: TeamRow) => <StateLine tone={p.open ? 'ok' : 'bad'} text={p.open ? t.open : t.closed} />;
  const action = shown ? button(shown) : null;
  return (
    <>
      <ControlLines
        list={list}
        add={add}
        empty={{ icon: PERSON, ...empty }}
        onOpen={onShow}
        line={(p) => ({
          mark: initials(p.fullName),
          name: p.fullName,
          chip: p.me ? <span className={styles.you}>{t.you}</span> : null,
          sub: role ? (
            <span className={members.lineSub}>
              <span className={members.lineRole}>{role(p)}</span>
            </span>
          ) : (
            <p className={`${lines.small} ${lines.mail}`}>{p.email}</p>
          ),
          third: access(p),
        })}
      />
      {shown ? (
        <InfoCard
          mark={initials(shown.fullName)}
          name={shown.fullName}
          under={access(shown)}
          alerts={shown.lastSeenAt && !shown.twoFactorOn ? [t.noTwo] : []}
          facts={
            <>
              <Fact label={t.email}>{shown.email}</Fact>
              {role ? <Fact label={a.role}>{role(shown)}</Fact> : null}
              <Fact label={a.lastSeen}>{shown.lastSeenAt ? whenText(a, shown.lastSeenAt) : t.never}</Fact>
              <Fact label={messages.tables.since}>{dateText(shown.createdAt)}</Fact>
            </>
          }
          buttons={action ? [action] : []}
          onClose={() => onShow(null)}
        />
      ) : null}
    </>
  );
}
