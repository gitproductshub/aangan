'use client';

import type { ReactNode } from 'react';
import { Badge } from '../../../components/Chip';
import { usePreferences } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import { dateText } from '../../../lib/date';
import { initials } from '../../../lib/panel-nav';
import admin from './Admin.module.css';
import styles from './Control.module.css';
import type { TeamRow } from './control-types';
import demo from './Demo.module.css';
import { whenText } from './member-types';

/** One person of the Aangan team (Super Admins, Staff): who, his role, last use, access, and the button in `children`. */
export function PersonCard({ person: p, role, children }: { person: TeamRow; role?: string; children: ReactNode }) {
  const { messages } = usePreferences();
  const t = messages.team;
  return (
    <li className={demo.invite}>
      <div className={styles.person}>
        <span className={admin.avatar} aria-hidden="true">
          {initials(p.fullName)}
        </span>
        <div className={styles.personText}>
          <p className={styles.personName}>
            {p.fullName}
            {p.me ? <span className={styles.you}>{t.you}</span> : null}
          </p>
          <p className={styles.personMail}>{p.email}</p>
        </div>
      </div>
      {role ? <p className={demo.gives}>{role}</p> : null}
      <p className={demo.inviteSub}>
        {p.lastSeenAt ? fill(t.last, { t: whenText(messages.admin, p.lastSeenAt) }) : t.never} · {fill(t.since, { d: dateText(p.createdAt) })}
        {p.lastSeenAt && !p.twoFactorOn ? (
          <>
            <br />
            {t.noTwo}
          </>
        ) : null}
      </p>
      <div className={styles.personFoot}>
        <Badge tone={p.open ? 'ok' : 'bad'}>{p.open ? t.open : t.closed}</Badge>
        {children}
      </div>
    </li>
  );
}
