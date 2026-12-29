'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Icon, ICON } from '../../../components/icons';
import { useMessages } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import { useBackCloses } from '../../../lib/unfinished';
import { useScrollLock } from '../../../lib/useScrollLock';
import admin from '../_admin/Admin.module.css';
import dialog from '../Settings.module.css';
import { HelpContent } from './HelpContent';
import { ASK } from './icon';
import { ReportProblem } from './ReportProblem';
import styles from './Support.module.css';
import { useTicketNumbers } from './useTicketNumbers';

/** Help is open there already. */
const HELP_HERE = /^\/app\/(help|my-tickets)(\/|$)/;

/**
 * "Help" on every screen of a member (Common p4). It opens over the page, so nothing that is being written gets lost.
 * `word` = with its name (greeting card of Home on a phone).
 */
export function HelpButton({ word = false, className }: { word?: boolean; className?: string }) {
  const t = useMessages().support;
  const page = usePathname();
  const unread = useTicketNumbers();
  const [open, setOpen] = useState<'help' | 'report' | null>(null);
  if (HELP_HERE.test(page)) return null;
  return (
    <>
      <button type="button" className={`${word ? styles.helpWord : styles.help} ${className ?? ''}`} aria-label={unread > 0 ? `${t.button} (${fill(t.newAnswers, { n: unread })})` : t.button} aria-haspopup="dialog" onClick={() => setOpen('help')}>
        <Icon path={ASK} size={word ? 18 : 20} strokeWidth={1.9} />
        {word ? t.button : null}
        {unread > 0 ? <span className={styles.dot} /> : null}
      </button>
      {open === 'help' ? <HelpCard page={page} onReport={() => setOpen('report')} onClose={() => setOpen(null)} /> : null}
      {open === 'report' ? <ReportProblem page={page} onClose={() => setOpen(null)} /> : null}
    </>
  );
}

function HelpCard({ page, onReport, onClose }: { page: string; onReport: () => void; onClose: () => void }) {
  const messages = useMessages();
  const box = useRef<HTMLElement>(null);
  useScrollLock();
  useBackCloses(true, onClose);
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      opener?.focus();
    };
    // Once per opening; onClose only writes state.
  }, []);
  return (
    <div className={dialog.backdrop} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <section ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={messages.support.title} className={`${dialog.dialog} ${dialog.brandDialog} ${styles.card}`}>
        <div className={`${dialog.dHead} ${styles.cardHead}`}>
          <span className={dialog.dIcon}>
            <Icon path={ASK} size={20} />
          </span>
          <h2 className={`${dialog.dTitle} ${admin.dialogTitle}`}>{messages.support.title}</h2>
          <button type="button" className={dialog.dClose} aria-label={messages.common.close} onClick={onClose}>
            <Icon path={ICON.close} size={20} strokeWidth={2.2} />
          </button>
        </div>
        <HelpContent page={page} onReport={onReport} onLeave={onClose} />
      </section>
    </div>
  );
}
