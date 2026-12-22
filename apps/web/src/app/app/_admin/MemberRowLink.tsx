'use client';

import Link from 'next/link';
import { Badge } from '../../../components/Chip';
import { usePreferences } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import { ago } from '../../../lib/ago';
import { initials } from '../../../lib/panel-nav';
import styles from './Admin.module.css';
import { flagTexts, type MemberRow, stateLabel, STATE_TONE } from './member-types';

/** One member in the approval queue, like a row of the locked customers list: initials, name, role and city, how long ago, state on the right. */
export function MemberRowLink({ member }: { member: MemberRow }) {
  const { messages, locale } = usePreferences();
  const t = messages.admin;
  return (
    <Link href={`/app/members/${member.id}`} prefetch={false} className={styles.row}>
      <span className={styles.avatar} aria-hidden="true">
        {initials(member.fullName)}
      </span>
      <span className={styles.rowText}>
        <span className={styles.name}>{member.fullName}</span>
        <span className={styles.rowSub}>
          {[messages.panel.role[member.role], member.city].filter(Boolean).join(' · ')}
        </span>
        <span className={styles.rowSub}>{fill(t.joined, { t: ago(member.createdAt, locale) || messages.settings.justNow })}</span>
        {flagTexts(t, member.flags).map((text) => (
          <span key={text} className={styles.flag}>
            {text}
          </span>
        ))}
      </span>
      <Badge tone={STATE_TONE[member.status]}>{stateLabel(t, member, locale)}</Badge>
    </Link>
  );
}
