'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { usePreferences } from '../../components/PreferencesProvider';
import { SkeletonList } from '../../components/Skeleton';
import { api } from '../../lib/api';
import { type Member, MemberProvider } from './member-context';
import { Shell } from './Shell';
import { BlockedScreen, ConsentScreen, ExpiredScreen, PendingScreen } from './StateScreen';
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
  // Terms / Privacy agreed to at the live version (V3-2); a changed policy asks again before the panel.
  const [consent, setConsent] = useState<{ current: boolean; policyVersion: string } | null>(null);

  useEffect(() => {
    let active = true;
    const check = () =>
      void api<{ member: Member | null }>('/auth/session').then((res) => {
        if (!active) return;
        if (res.ok && res.data.member) {
          setMember(res.data.member);
          void api<{ current: boolean; policyVersion: string }>('/account/consent').then((c) => {
            if (active && c.ok && typeof c.data.current === 'boolean') setConsent(c.data);
          });
        } else router.replace('/login');
        setChecked(true);
      });
    check();
    // Settings changed the name: show the new one in the header and menu.
    window.addEventListener('aangan:profile', check);
    return () => {
      active = false;
      window.removeEventListener('aangan:profile', check);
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

  if (consent && !consent.current && !['SUSPENDED', 'BLOCKED', 'CLOSED'].includes(member.status)) {
    return <ConsentScreen policyVersion={consent.policyVersion} onDone={() => setConsent({ ...consent, current: true })} />;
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
