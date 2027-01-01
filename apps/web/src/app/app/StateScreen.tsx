'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { Brand } from '../../components/Brand';
import { Icon } from '../../components/icons';
import { LanguageSwitch } from '../../components/LanguageSwitch';
import { usePreferences } from '../../components/PreferencesProvider';
import { ThemeToggle } from '../../components/ThemeToggle';
import { Button } from '../../components/Button';
import { OneLine } from '../../components/OneLine';
import { fill } from '../../i18n/config';
import { api } from '../../lib/api';
import { dateText } from '../../lib/date';
import { BackArrow } from './BackArrow';
import { ContactActions } from './ContactActions';
import { ASK } from './_support/icon';
import styles from './StateScreen.module.css';
import { useLogout } from './useLogout';

const LOGOUT = 'M14 8V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h7a2 2 0 0 0 2-2v-2M9 12h12l-3-3M18 15l3-3';
const CLOCK = 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M12 7v5l3 3';
export const LOCK = 'M5 13a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2zM8 11V7a4 4 0 1 1 8 0v4M12 15v2';

/** The way to help and to his tickets, also while the panel is closed for him (Phase 9.2). */
export function HelpLink() {
  return (
    <Link href="/app/help" className={styles.helpLink}>
      <Icon path={ASK} size={20} strokeWidth={1.9} />
      {usePreferences().messages.support.report}
    </Link>
  );
}

/** The pages that stay open while the panel of a member is closed now, with the arrow back to his screen. */
export function HelpFrame({ children }: { children: ReactNode }) {
  const { support: t, panel, pay, agreement } = usePreferences().messages;
  const path = usePathname();
  const title = path === '/app/help' ? t.title : path === '/app/my-tickets' ? t.mine : path.startsWith('/app/my-tickets/') ? t.one : path === '/app/account' ? panel.title.account : path === '/app/agreements' ? agreement.pages.agreements[0] : path.startsWith('/app/agreements/') ? agreement.one : pay.title;
  return <WideFrame title={title}>{children}</WideFrame>;
}

/** Header with language and theme, then a wide page; `title`: with the arrow back beside it. */
export function WideFrame({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <div className={styles.root} data-surface="panel">
      <header className={styles.header}>
        <Brand />
        <div className={styles.headerRight}>
          <LanguageSwitch />
          <ThemeToggle />
        </div>
      </header>
      <main className={styles.helpMain}>
        {title ? (
          <div className={styles.helpHead}>
            <BackArrow />
            <h1>{title}</h1>
          </div>
        ) : null}
        {children}
      </main>
    </div>
  );
}

export function LogoutButton() {
  const { messages } = usePreferences();
  const { logout, leaving } = useLogout();
  return (
    <button type="button" className={styles.logout} onClick={logout} disabled={leaving}>
      <Icon path={LOGOUT} size={20} strokeWidth={1.9} />
      {messages.session.logout}
    </button>
  );
}

/** Frame of the screens that replace the panel: header with language + theme, one card, Log out. */
export function StateFrame({ icon, bad = false, title, sub, children }: { icon: string; bad?: boolean; title: string; sub: string; children: ReactNode }) {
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
        <div className={styles.card}>
          <span className={`${styles.icon} ${bad ? styles.iconBad : ''}`}>
            <Icon path={icon} size={28} strokeWidth={1.9} />
          </span>
          <h1 className={styles.title}>{title}</h1>
          <p className={styles.sub}>{sub}</p>
          {children}
          <LogoutButton />
        </div>
      </main>
    </div>
  );
}

/** Demo OFF: registration done, waits for Aangan (P1 Demo, Common p3). */
export function PendingScreen() {
  const t = usePreferences().messages.panel;
  return (
    <StateFrame icon={CLOCK} title={t.pendingTitle} sub={t.pendingSub}>
      <ContactActions />
      <HelpLink />
    </StateFrame>
  );
}

function LockedFrame({ title, sub, help = true }: { title: string; sub: string; help?: boolean }) {
  return (
    <StateFrame icon={LOCK} bad title={title} sub={sub}>
      <ContactActions />
      {help ? <HelpLink /> : null}
    </StateFrame>
  );
}

/** On hold for some days (opens by itself then), or, without a date, until Aangan opens it (owner, 23/12/2026). */
export function SuspendedScreen({ until }: { until: string | null }) {
  const t = usePreferences().messages.panel;
  return until ? (
    <LockedFrame title={fill(t.suspendedTillTitle, { d: dateText(until) })} sub={t.suspendedTillSub} />
  ) : (
    <LockedFrame title={t.suspendedTitle} sub={t.blockedSub} />
  );
}

/** Blocked: opens only when Aangan opens it (Common p3). */
export function BlockedScreen() {
  const t = usePreferences().messages.panel;
  return <LockedFrame title={t.blockedTitle} sub={t.blockedSub} />;
}

export function ClosedScreen() {
  const t = usePreferences().messages.panel;
  return <LockedFrame title={t.closedTitle} sub={t.blockedSub} help={false} />;
}

const CHECK = 'M5 12l5 5l10-10';
const DOC = 'M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6';

/** After the Terms / Privacy changed (V3-2), or at the first login of a member Super Admin added (`first`, Phase 10.7): the member agrees again (two boxes, never pre-ticked) before the panel. */
export function ConsentScreen({ policyVersion, first, onDone }: { policyVersion: string; first?: boolean; onDone: () => void }) {
  const { messages } = usePreferences();
  const t = messages.consent;
  const [terms, setTerms] = useState(false);
  const [privacy, setPrivacy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const go = async () => {
    setBusy(true);
    setError(null);
    const res = await api('/account/consent', { method: 'POST', body: { acceptTerms: true, acceptPrivacy: true, policyVersion } });
    setBusy(false);
    if (res.ok) return onDone();
    if (res.error.code !== 'POLICY_CHANGED') return setError(t.fail);
    // A newer version came while this screen was open: AppGate asks the server which one, and it must be ticked again.
    setTerms(false);
    setPrivacy(false);
    setError(messages.register.policyChanged);
    window.dispatchEvent(new Event('aangan:profile'));
  };
  return (
    <StateFrame icon={DOC} title={first ? t.first : t.title} sub={first ? t.firstSub : t.sub}>
      <div className={styles.consentList}>
        {(
          [
            [terms, setTerms, t.terms, '/terms'],
            [privacy, setPrivacy, t.privacy, '/privacy'],
          ] as const
        ).map(([on, set, label, href]) => (
          <div key={href} className={styles.consentRow}>
            <button type="button" role="checkbox" aria-checked={on} aria-label={label} className={styles.boxTap} onClick={() => set(!on)}>
              <span className={styles.box}>
                <Icon path={CHECK} size={14} strokeWidth={3.2} />
              </span>
            </button>
            <span>{label}</span>
            <a href={href} target="_blank" rel="noopener">
              {t.read}
            </a>
          </div>
        ))}
      </div>
      {error ? <OneLine>{error}</OneLine> : null}
      <Button fullWidth disabled={!terms || !privacy || busy} aria-busy={busy} onClick={() => void go()}>
        {t.go}
      </Button>
    </StateFrame>
  );
}
