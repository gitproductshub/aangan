'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { usePreferences } from '../../components/PreferencesProvider';
import { SkeletonList } from '../../components/Skeleton';
import { api } from '../../lib/api';
import { personActive } from '../../lib/activity';
import { openLiveLine, REFRESH_EVENT } from '../../lib/live';
import { UnfinishedGuard } from '../../components/UnfinishedGuard';
import { BackGuard } from './BackGuard';
import { type Member, MemberProvider } from './member-context';
import { Shell } from './Shell';
import { BlockedScreen, ClosedScreen, ConsentScreen, ExpiredScreen, PendingScreen, SuspendedScreen } from './StateScreen';
import styles from './StateScreen.module.css';
import { useToLogin } from './useToLogin';

interface Consent {
  current: boolean;
  policyVersion: string;
}

/**
 * Everything under /app: asks the server who is logged in (from the browser, so a "Remember me" cookie renews, owner
 * rule 15 Dec) and shows the right thing for the account state (Common p3, V5-22):
 * Active / Demo = the panel of the role; Pending = wait screen; Demo ended = plan screen; Suspended / Blocked = block
 * screen. Not logged in = login screen. The server decides again on every request; this only picks the screen.
 */
export function AppGate({ children }: { children: ReactNode }) {
  const { messages } = usePreferences();
  const toLogin = useToLogin();
  const [member, setMember] = useState<Member | null>(null);
  const [checked, setChecked] = useState(false);
  // Terms / Privacy agreed to at the live version (V3-2); a changed policy asks again before the panel.
  const [consent, setConsent] = useState<Consent | null>(null);
  // Live line working (events reach this screen at once): the 30-second check is then not needed.
  const live = useRef(false);
  const loggedIn = member !== null;
  const admin = member?.sessionKind === 'admin';

  useEffect(() => {
    let active = true;
    const check = () =>
      void api<{ member: Member | null }>('/auth/session').then((res) => {
        if (!active) return;
        if (res.ok && res.data.member) {
          setMember(res.data.member);
          void api<Consent>('/account/consent').then((c) => {
            if (active && c.ok && typeof c.data.current === 'boolean') setConsent(c.data);
          });
        } else void toLogin();
        setChecked(true);
      });
    check();
    // Settings changed the name: show the new one in the header and menu.
    window.addEventListener('aangan:profile', check);
    // Logged out on another device ("Log out from all devices"): the live line tells this screen at once (below);
    // without it, the screen finds out within half a minute, and at once when the person comes back to it (owner, 17 Dec).
    const recheck = () => {
      if (document.visibilityState === 'hidden') return;
      check();
      window.dispatchEvent(new Event(REFRESH_EVENT));
    };
    const timer = window.setInterval(() => !live.current && recheck(), 30_000);
    window.addEventListener('focus', recheck);
    document.addEventListener('visibilitychange', recheck);
    return () => {
      active = false;
      window.removeEventListener('aangan:profile', check);
      window.clearInterval(timer);
      window.removeEventListener('focus', recheck);
      document.removeEventListener('visibilitychange', recheck);
    };
  }, [toLogin]);

  // Live sync (CLAUDE.md section 20): open while logged in; a "session" / "account" event = ask the server again;
  // "approvals" (Super Admin) / "listings" (a member's property was decided) = the open list refreshes itself.
  useEffect(() => {
    if (!loggedIn) return;
    const close = openLiveLine(
      (event) => window.dispatchEvent(new Event(event === 'approvals' || event === 'listings' ? REFRESH_EVENT : 'aangan:profile')),
      (working) => {
        live.current = working;
      },
    );
    return () => {
      live.current = false;
      close();
    };
  }, [loggedIn]);

  // Super Admin / staff: 30 minutes without use = logged out (V5-24). Work that sends nothing (reading, typing a long
  // text) is use too, so the server is told while the person is active. Without the live line the check above does it.
  useEffect(() => {
    if (!admin) return;
    const timer = window.setInterval(() => {
      if (!live.current || !personActive()) return;
      void api<{ member: Member | null }>('/auth/session').then((res) => {
        if (res.ok && !res.data.member) window.dispatchEvent(new Event('aangan:profile'));
      });
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [admin]);

  if (!member || !checked) {
    return (
      <div className={styles.root} data-surface="panel">
        <main className={styles.main}>
          <SkeletonList rows={2} label={messages.common.loading} />
        </main>
      </div>
    );
  }

  return (
    <>
      <MemberView member={member} consent={consent} onConsent={() => consent && setConsent({ ...consent, current: true })}>
        {children}
      </MemberView>
      <BackGuard />
      <UnfinishedGuard />
    </>
  );
}

/** What this member sees: the agreement, the panel, or the screen of the account state. */
function MemberView({ member, consent, onConsent, children }: { member: Member; consent: Consent | null; onConsent: () => void; children: ReactNode }) {
  if (consent && !consent.current && !['SUSPENDED', 'BLOCKED', 'CLOSED'].includes(member.status)) {
    return <ConsentScreen policyVersion={consent.policyVersion} onDone={onConsent} />;
  }

  switch (member.status) {
    case 'PENDING':
      return <PendingScreen />;
    case 'SUSPENDED':
      return <SuspendedScreen until={member.suspendedUntil ?? null} />;
    case 'BLOCKED':
      return <BlockedScreen />;
    case 'CLOSED':
      return <ClosedScreen />;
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
