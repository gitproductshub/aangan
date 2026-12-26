'use client';

import { useState } from 'react';
import { Icon, ICON } from '../../components/icons';
import { OneLineText } from '../../components/OneLine';
import { usePreferences } from '../../components/PreferencesProvider';
import { fill } from '../../i18n/config';
import type { Messages } from '../../i18n/en';
import { api } from '../../lib/api';
import { endUnfinished } from '../../lib/unfinished';
import type { AccountRole } from '../../lib/panel-nav';
import styles from './TestBar.module.css';

/** "Test Customer 2" as "Customer 2", in the language of the screen. */
export function testName(messages: Messages, role: AccountRole, name: string): string {
  // Somebody of the team of a builder's company: "Test Builder 1 Sales 2".
  const [, n, team, nth] = /(?: (\d+))?(?: (Manager|Sales)(?: (\d+))?)?$/.exec(name) ?? [];
  const words = team ? messages.invite.teamRoles[team === 'Manager' ? 'MANAGER' : 'SALES'] : null;
  return [[messages.panel.role[role], n].filter(Boolean).join(' '), [words, nth].filter(Boolean).join(' ')].filter(Boolean).join(': ');
}

/** The whole page anew: nothing of one login stays in the memory of the other. */
export const openAnew = (path: string) => window.location.replace(path);

/** "Switch panel" (Phase 2.9): over every screen while Super Admin works as a test account, with the way back. */
export function TestBar({ role, name }: { role: AccountRole; name: string }) {
  const { messages } = usePreferences();
  const t = messages.switchPanel;
  const [leaving, setLeaving] = useState(false);
  const back = async () => {
    setLeaving(true);
    await api('/auth/test/end', { method: 'POST' });
    // Over already (another tab): the page shows it.
    await endUnfinished();
    openAnew('/app/switch-panel');
  };
  return (
    <div className={styles.bar} role="region" aria-label={t.title}>
      <OneLineText className={styles.text}>{fill(t.testing, { role: testName(messages, role, name) })}</OneLineText>
      <button type="button" className={styles.back} aria-label={t.back} disabled={leaving} aria-busy={leaving} onClick={() => void back()}>
        <Icon path={ICON.chevronLeft} size={16} strokeWidth={2.4} />
        <span className={styles.long}>{t.back}</span>
        <span className={styles.short}>{t.backShort}</span>
      </button>
    </div>
  );
}
