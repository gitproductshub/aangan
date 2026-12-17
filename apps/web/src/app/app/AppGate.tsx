'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { usePreferences } from '../../components/PreferencesProvider';
import { SkeletonList } from '../../components/Skeleton';
import { api } from '../../lib/api';
import { type Member, MemberProvider } from './member-context';
import { Shell } from './Shell';
import { BlockedScreen, ExpiredScreen, PendingScreen } from './StateScreen';
import styles from './StateScreen.module.css';

/**
 * Everything under /app: asks the server who is logged in (from the browser, so a "Remember me" cookie renews, owner
 * rule 15 Dec) and shows the right thing for the account state (Common p3, V5-22):
 * Active / Demo = the panel of the role; Pending = wait screen; Demo ended = plan screen; Suspended / Blocked = block
 * screen. Not logged in = login screen. The server decides again on every request; this only picks the screen.
 */
export function AppGate({ children }: { children: ReactNode }) {
  const { messages } = usePreferences();
  const router = useRouter();
  const [member, setMember] = useState<Member | null>(null);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    let active = true;
    void api<{ member: Member | null }>('/auth/session').then((res) => {
      if (!active) return;
      if (res.ok && res.data.member) setMember(res.data.member);
      else router.replace('/login');
      setChecked(true);
    });
    return () => {
      active = false;
    };
  }, [router]);

  if (!member || !checked) {
    return (
      <div className={styles.root} data-surface="panel">
        <main className={styles.main}>
          <SkeletonList rows={2} label={messages.common.loading} />
        </main>
      </div>
    );
  }

  switch (member.status) {
    case 'PENDING':
      return <PendingScreen />;
    case 'SUSPENDED':
    case 'BLOCKED':
    case 'CLOSED':
      return <BlockedScreen />;
    case 'DEMO_EXPIRED':
      return <ExpiredScreen />;
    default:
      return (
        <MemberProvider value={member}>
          <Shell>{children}</Shell>
        </MemberProvider>
      );
  }
}
