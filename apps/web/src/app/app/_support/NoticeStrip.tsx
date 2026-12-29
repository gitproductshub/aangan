'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import type { Locale } from '../../../i18n/config';
import { ALERT } from '../_admin/MemberRows';
import styles from './NoticeStrip.module.css';

export interface RunningNotice {
  id: string;
  words: Record<Locale, string>;
}
const KEY = 'aangan-notices-closed';
function closedOnes(): string[] {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(kept) ? kept.filter((id) => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export function NoticeLine({ words, onClose }: { words: string; onClose?: () => void }) {
  const { messages } = usePreferences();
  return (
    <div className={styles.line} role={onClose ? 'status' : undefined}>
      <Icon path={ALERT} size={20} strokeWidth={2} />
      <p>{words}</p>
      {onClose ? (
        <button type="button" aria-label={messages.common.close} onClick={onClose}>
          <Icon path={ICON.close} size={16} strokeWidth={2.4} />
        </button>
      ) : null}
    </div>
  );
}

/** "Known problem" (P7; Phase 9.10): on top of every page of the panel until the member closes it; in Help it always stands. */
export function NoticeStrip({ notices }: { notices: RunningNotice[] }) {
  const { locale } = usePreferences();
  const help = usePathname() === '/app/help';
  const [closed, setClosed] = useState<string[] | null>(null);
  useEffect(() => setClosed(closedOnes()), []);
  const left = closed ? notices.filter(({ id }) => help || !closed.includes(id)) : [];
  if (left.length === 0) return null;
  const close = (id: string) => {
    const next = [...(closed ?? []), id].slice(-10);
    setClosed(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // Private window: it stays closed until the page is opened again.
    }
  };
  return (
    <div className={styles.strip}>
      {left.map(({ id, words }) => (
        <NoticeLine key={id} words={words[locale]} onClose={help && closed?.includes(id) ? undefined : () => close(id)} />
      ))}
    </div>
  );
}
