'use client';

import { usePathname } from 'next/navigation';
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { usePreferences } from '../../components/PreferencesProvider';
import { SkeletonList } from '../../components/Skeleton';
import { api } from '../../lib/api';
import { dropKept, keptIds } from '../../lib/kept';
import { LOCK_AFTER_MS, longIdle, personActive } from '../../lib/activity';
import { openLiveLine, REFRESH_EVENT } from '../../lib/live';
import { forgetStart, notePanelRole, oldStart, startedHere } from '../../lib/start';
import { UnfinishedGuard } from '../../components/UnfinishedGuard';
import { BackGuard } from './BackGuard';
import { LockScreen } from './LockScreen';
import { type Member, MemberProvider } from './member-context';
import { Shell } from './Shell';
import { BlockedScreen, ClosedScreen, ConsentScreen, HelpFrame, PendingScreen, SuspendedScreen } from './StateScreen';
import styles from './StateScreen.module.css';
import { OverScreen } from './_plan/OverScreen';
import { lookOfPage } from '../../lib/features';
import { FeatureOff, PanelOff } from './FeatureOff';
import { asksSupport } from './_support/MembersOnly';
import { OutOfTeam } from './_builder/OutOfTeam';
import { NoticeStrip, type RunningNotice } from './_support/NoticeStrip';
import { TestBar } from './TestBar';
import { LookBar } from './_care/LookBar';
import { LookHome, LookShut } from './_care/LookPages';
import { leaveLook, lookingAt, mayLook, setLookingAt } from '../../lib/look';
import { rememberThen } from './_agreement/then';
import { useToLogin } from './useToLogin';

interface Session {
  member: Member | null;
  /** Super Admin / staff after 30 minutes without use (Phase 2.9): whose lock screen. */
  locked?: { fullName: string };
  /** "Known problem" for this member (Phase 9.10). */
  notices?: RunningNotice[];
}
interface Consent {
  /** Whose answer it is: another member can come in the same tab ("Switch panel"). */
  of: string;
  current: boolean;
  policyVersion: string;
  /** Never agreed yet: Super Admin added this member. */
  first?: boolean;
}

/**
 * Everything under /app: asks the server who is logged in (from the browser, so a "Remember me" cookie renews, owner
 * rule 15 Dec) and shows the right thing for the account state (Common p3, V5-22):
 * Active / Demo = the panel of the role; Pending = wait screen; Demo ended = plan screen; Suspended / Blocked = block
 * screen. Super Admin / staff after 30 minutes = lock screen, and nothing of the page stays. Not logged in = login screen. The server decides again on every request; this only picks the screen.
 */
/** A new notice reaches every open screen within so long. */
const NOTICE_SPREAD_MS = 10_000;

export function AppGate({ children }: { children: ReactNode }) {
  const { messages } = usePreferences();
  const toLogin = useToLogin();
  const [member, setMember] = useState<Member | null>(null);
  const [notices, setNotices] = useState<RunningNotice[]>([]);
  const [locked, setLocked] = useState<Session['locked']>();
  // The computer slept for longer than the lock takes: nothing is shown until the server has said how it stands.
  const [away, setAway] = useState(false);
  const answered = useRef(0);
  // Terms / Privacy agreed to at the live version (V3-2); a changed policy asks again before the panel.
  const [consent, setConsent] = useState<Consent | null>(null);
  // Live line working (events reach this screen at once): the 30-second check is then not needed.
  const live = useRef(false);
  const loggedIn = member !== null;
  const admin = member?.sessionKind === 'admin';
  const hideIfAway = useRef(() => {});
  const inside = useRef(false);
  useEffect(() => {
    inside.current = loggedIn && !admin;
  }, [loggedIn, admin]);
  useEffect(() => {
    hideIfAway.current = () => admin && Date.now() - answered.current >= LOCK_AFTER_MS && setAway(true);
  }, [admin]);

  useEffect(() => {
    if (oldStart()) return window.location.replace('/start');
    let active = true;
    const check = () =>
      void api<Session>('/auth/session').then((res) => {
        if (!active) return;
        // No internet: the page stays as it is, and is asked again. Super Admin and staff never stay without an answer.
        if (!res.ok && res.status === 0 && inside.current) return;
        const who = res.ok ? res.data.member : null;
        if (who) {
          answered.current = Date.now();
          // The look is over, or ended in another tab: back to the page of the member, as himself.
          const looked = lookingAt();
          if (looked && !who.look) {
            setLookingAt(null);
            return leaveLook(looked);
          }
          setLookingAt(who.look ? who.id : null);
          if (!who.look) notePanelRole(who);
          forgetStart();
          setLocked(undefined);
          setMember(who);
          setNotices(res.ok ? (res.data.notices ?? []) : []);
          if (!who.look) void keptIds(who.id);
          void api<Omit<Consent, 'of'>>('/account/consent').then((c) => {
            if (active && c.ok && typeof c.data.current === 'boolean') setConsent({ ...c.data, of: who.id });
          });
        } else if (res.ok && res.data.locked) {
          forgetStart();
          setLocked(res.data.locked);
          setMember(null);
        } else {
          if (res.ok) void dropKept();
          // The app was just opened and the login is over: the website, not the login (owner rule 26/12/2026).
          if (startedHere()) return window.location.replace('/');
          rememberThen();
          void toLogin();
        }
        setAway(false);
      });
    check();
    // Settings changed the name: show the new one in the header and menu.
    window.addEventListener('aangan:profile', check);
    // Logged out on another device ("Log out from all devices"): the live line tells this screen at once (below);
    // without it, the screen finds out within half a minute, and at once when the person comes back to it (owner, 17 Dec).
    const recheck = () => {
      if (document.visibilityState === 'hidden') return;
      hideIfAway.current();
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
  // "approvals" (Super Admin) / "listings" (a member's property was decided) /
  // "enquiries" (somebody asked, a visit) = the open list refreshes itself.
  useEffect(() => {
    if (!loggedIn) return;
    let later: number | undefined;
    const close = openLiveLine(
      (event) => {
        // A known problem is told to everybody at once: the open screens ask again one after the other, not all in the same second.
        if (event === 'notices') {
          window.clearTimeout(later);
          later = window.setTimeout(() => window.dispatchEvent(new Event('aangan:profile')), Math.random() * NOTICE_SPREAD_MS);
        } else window.dispatchEvent(new Event(event === 'session' || event === 'account' ? 'aangan:profile' : REFRESH_EVENT));
      },
      (working) => {
        live.current = working;
      },
    );
    return () => {
      live.current = false;
      window.clearTimeout(later);
      close();
    };
  }, [loggedIn]);

  // Super Admin / staff: 30 minutes without use = locked (Phase 2.9). Work that sends nothing (reading, typing a long
  // text) is use too, so the server is told while the person is active; and once nobody was here for so long, it is asked
  // whether to lock. Without the live line the check above does it.
  useEffect(() => {
    if (!admin) return;
    const timer = window.setInterval(() => {
      if (!live.current || (!personActive() && !longIdle())) return;
      hideIfAway.current();
      void api<Session>('/auth/session').then((res) => {
        if (res.ok && res.data.member) answered.current = Date.now();
        setAway(false);
        if (res.ok && !res.data.member) window.dispatchEvent(new Event('aangan:profile'));
      });
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [admin]);

  if (!locked && (!member || away)) {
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
      {locked ? (
        <LockScreen name={locked.fullName} />
      ) : member ? (
        // Another member in the same tab: everything starts anew.
        <Fragment key={member.id}>
          {member.look ? <LookBar name={member.fullName} until={member.look.until} privateData={member.look.private} /> : member.test || member.house ? <TestBar role={member.role} name={member.fullName} house={member.house} /> : null}
          <MemberView member={member} notices={notices} consent={consent?.of === member.id ? consent : null} onConsent={() => consent && setConsent({ ...consent, current: true })}>
            {children}
          </MemberView>
        </Fragment>
      ) : null}
      <BackGuard />
      <UnfinishedGuard />
    </>
  );
}

const HELPLESS: Member['status'][] = ['PENDING', 'SUSPENDED', 'BLOCKED', 'DEMO_EXPIRED'];

/** Demo or plan over: the bill he pays, and what never costs anything (V5-22; Phase 11.8): agreements and his own data. */
const OPEN_WHEN_OVER = /^\/app\/(plan\/[^/]+|agreements(\/.*)?|account)$/;

/** What this member sees: the agreement, the panel, or the screen of the account state. */
function MemberView({ member, notices, consent, onConsent, children }: { member: Member; notices: RunningNotice[]; consent: Consent | null; onConsent: () => void; children: ReactNode }) {
  const path = usePathname();
  const closed = lookOfPage(member.off, path);
  if (consent && !consent.current && !['SUSPENDED', 'BLOCKED', 'CLOSED'].includes(member.status)) {
    return <ConsentScreen policyVersion={consent.policyVersion} first={consent.first} onDone={onConsent} />;
  }

  // Whose panel is closed now still writes to support and reads its answers (Common p4; Phase 9.2).
  if (asksSupport(member.role) && (HELPLESS.includes(member.status) || member.team?.role === 'OUT' || member.off?.panel) && /^\/app\/(help|my-tickets)(\/|$)/.test(path))
    return (
      <MemberProvider value={member}>
        <HelpFrame>{children}</HelpFrame>
      </MemberProvider>
    );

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
      return (
        <MemberProvider value={member}>{OPEN_WHEN_OVER.test(path) ? <HelpFrame>{children}</HelpFrame> : <OverScreen />}</MemberProvider>
      );
    default:
      if (member.team?.role === 'OUT') return <OutOfTeam />;
      if (member.off?.panel) return <PanelOff look={member.off.panel} />;
      return (
        <MemberProvider value={member}>
          <Shell>
            <NoticeStrip notices={notices} />
            {closed ? <FeatureOff look={closed} /> : !member.look || mayLook(path, member.look) ? children : path === '/app' ? <LookHome /> : <LookShut />}
          </Shell>
        </MemberProvider>
      );
  }
}
