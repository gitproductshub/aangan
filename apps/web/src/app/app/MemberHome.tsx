'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Brand } from '../../components/Brand';
import { Icon } from '../../components/icons';
import { LanguageSwitch } from '../../components/LanguageSwitch';
import { usePreferences } from '../../components/PreferencesProvider';
import { SkeletonList } from '../../components/Skeleton';
import { ThemeToggle } from '../../components/ThemeToggle';
import { useToast } from '../../components/Toast';
import { fill } from '../../i18n/config';
import { api } from '../../lib/api';
import styles from './MemberHome.module.css';

const LOGOUT = 'M14 8V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h7a2 2 0 0 0 2-2v-2M9 12h12l-3-3M18 15l3-3';

interface Member {
  id: string;
  fullName: string;
  sessionKind: 'remembered' | 'browser' | 'admin';
}

/**
 * Asks the server who is logged in. The call goes from the browser, so a "Remember me" session renews its cookie
 * (owner rule 15 Dec, V5 point 26). Not logged in -> back to the login screen. `/auth/session` answers 200 either way,
 * so a logged-out visit leaves no error in the browser console (Done checklist, owner rule 16 Dec).
 */
export function MemberHome() {
  const { messages } = usePreferences();
  const t = messages.session;
  const router = useRouter();
  const toast = useToast();
  const [member, setMember] = useState<Member | null>(null);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    let active = true;
    void api<{ member: Member | null }>('/auth/session').then((res) => {
      if (!active) return;
      if (res.ok && res.data.member) setMember(res.data.member);
      else router.replace('/login');
    });
    return () => {
      active = false;
    };
  }, [router]);

  const logout = async () => {
    setLeaving(true);
    await api('/auth/logout', { method: 'POST' });
    toast(t.loggedOut);
    router.replace('/login');
  };

  return (
    <div className={styles.root} data-surface="panel">
      <header className={styles.header}>
        <Brand />
        <div className={styles.headerRight}>
          <LanguageSwitch />
          <ThemeToggle />
        </div>
      </header>
      <main className={styles.main}>
        {member ? (
          <div className={styles.card}>
            <h1 className={styles.title}>{fill(t.hello, { name: member.fullName })}</h1>
            <p className={styles.sub}>{t.loggedIn}</p>
            <p className={styles.sub}>{t[member.sessionKind]}</p>
            <button type="button" className={styles.logout} onClick={logout} disabled={leaving}>
              <Icon path={LOGOUT} size={20} strokeWidth={1.9} />
              {t.logout}
            </button>
          </div>
        ) : (
          <SkeletonList rows={2} label={messages.common.loading} />
        )}
      </main>
    </div>
  );
}
