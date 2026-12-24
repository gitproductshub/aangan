'use client';

import type { ReactNode } from 'react';
import { Badge } from '../../../components/Chip';
import { usePreferences } from '../../../components/PreferencesProvider';
import { dateText } from '../../../lib/date';
import { initials } from '../../../lib/panel-nav';
import styles from './Control.module.css';
import type { TeamRow } from './control-types';
import { ControlTable, NameCell } from './ControlTable';
import control from './ControlTable.module.css';
import { whenText } from './member-types';
import members from './Members.module.css';
import type { useList } from './useList';

/** Computer: people of the Aangan team as lines (Super Admins, Staff); a phone shows them as <PersonCard>. */
export function PeopleTable({
  list,
  empty,
  widths,
  role,
  action,
}: {
  list: ReturnType<typeof useList<TeamRow>>;
  empty: { icon: string; title: string; sub?: string };
  widths: { last: number; since: number; status: number };
  role?: { width: number; text: (person: TeamRow) => string };
  action: (person: TeamRow) => ReactNode;
}) {
  const { messages } = usePreferences();
  const t = messages.team;
  const a = messages.admin;
  return (
    <ControlTable
      list={list}
      empty={empty}
      columns={[
        {
          label: messages.tables.person,
          cell: (p) => (
            <NameCell
              mark={initials(p.fullName)}
              name={
                <>
                  {p.fullName}
                  {p.me ? <span className={styles.you}>{t.you}</span> : null}
                </>
              }
              sub={p.email}
            />
          ),
        },
        ...(role ? [{ label: a.role, width: role.width, cell: (p: TeamRow) => <span className={members.role}>{role.text(p)}</span> }] : []),
        {
          label: a.lastSeen,
          width: widths.last,
          cell: (p) => (
            <>
              <span className={control.fact}>{p.lastSeenAt ? whenText(a, p.lastSeenAt) : t.never}</span>
              {p.lastSeenAt && !p.twoFactorOn ? <p className={control.small}>{t.noTwo}</p> : null}
            </>
          ),
        },
        { label: messages.tables.since, width: widths.since, cell: (p) => <span className={control.date}>{dateText(p.createdAt)}</span> },
        {
          label: a.status,
          width: widths.status,
          cell: (p) => (
            <Badge tone={p.open ? 'ok' : 'bad'} className={members.dotted}>
              {p.open ? t.open : t.closed}
            </Badge>
          ),
        },
      ]}
      action={{ label: a.action, width: 120, cell: action }}
    />
  );
}
