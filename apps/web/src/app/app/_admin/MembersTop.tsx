'use client';

import Link from 'next/link';
import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import { days, type MembersSummary, type StateFilter } from './member-types';
import styles from './Members.module.css';

const PERSON = 'M8 7a4 4 0 1 0 8 0a4 4 0 0 0-8 0M6 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2';
export const CLOCK = 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M12 7v5l3 2';
const CHECK = 'M5 12l5 5l10-10';
const STOP = 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M5.7 5.7l12.6 12.6';
const ARROW = 'M5 12h14M13 6l6 6l-6 6';

/**
 * The four cards and, only while someone waits, the orange strip that opens Approvals (V5-33). A tap on a card shows its
 * members (owner, 22 Dec): Waiting opens Approvals, the others filter the list below. `shown` = the card shown there now.
 */
export function MembersTop({ summary, shown, onShow }: { summary: MembersSummary | null; shown: StateFilter | null; onShow: (status: StateFilter | null) => void }) {
  const { messages, locale } = usePreferences();
  const t = messages.admin;
  const s = summary;
  const card = (opens: StateFilter | 'ALL', tone: string | undefined, icon: string, label: string, value: number | undefined, sub: string, subTone?: string) => {
    const inside = (
      <>
        <span className={`${styles.statIcon} ${tone}`}>
          <Icon path={icon} size={20} />
        </span>
        <span className={styles.statText}>
          <span className={styles.statLabel}>{label}</span>
          <span className={styles.statValue}>
            {value ?? '–'}
            <Icon path={ICON.chevronRight} size={16} />
          </span>
          <span className={`${styles.statSub} ${subTone ?? ''}`}>{sub}</span>
        </span>
      </>
    );
    return opens === 'PENDING' ? (
      <Link href="/app/approvals" className={styles.stat}>
        {inside}
      </Link>
    ) : (
      <button type="button" aria-pressed={opens === 'ALL' ? undefined : shown === opens} className={styles.stat} onClick={() => onShow(opens === 'ALL' ? null : opens)}>
        {inside}
      </button>
    );
  };
  const waited = s?.oldestWaitingAt ? Math.floor((Date.now() - new Date(s.oldestWaitingAt).getTime()) / 86_400_000) : 0;
  const oldest = (text: string) => (waited > 0 ? fill(text, { d: days(waited, locale) }) : t.oldestToday);
  const parts = (flagged: string, old: string) => [s?.flagged ? fill(flagged, { n: s.flagged }) : '', oldest(old)].filter(Boolean).join(' · ');

  return (
    <>
      <div className={styles.stats}>
        {card('ALL', styles.info, PERSON, t.total, s?.total, s ? fill(t.newWeek, { n: s.newThisWeek }) : '', styles.good)}
        {card('PENDING', styles.warn, CLOCK, t.waitingCard, s?.waiting, s?.waiting ? fill(t.flagged, { n: s.flagged }) : '', styles.warnText)}
        {card('ACTIVE', styles.ok, CHECK, t.state.ACTIVE, s?.active, s?.total ? fill(t.ofTotal, { n: Math.round((s.active / s.total) * 100) }) : '')}
        {card('HELD', styles.bad, STOP, t.held, s?.held, s?.held ? t.needsReview : '')}
      </div>
      {s && s.waiting > 0 ? (
        <div className={styles.strip}>
          <span className={`${styles.statIcon} ${styles.stripIcon} ${styles.warn}`}>
            <Icon path={CLOCK} size={18} />
          </span>
          <div className={styles.stripText}>
            <p className={styles.stripTitle}>
              <span className={styles.wideOnly}>{s.waiting === 1 ? t.stripOne : fill(t.strip, { n: s.waiting })}</span>
              <span className={styles.phoneOnly}>{fill(t.stripShort, { n: s.waiting })}</span>
            </p>
            <p className={styles.stripSub}>
              <span className={styles.wideOnly}>{parts(t.stripFlagged, t.oldest)}</span>
              <span className={styles.phoneOnly}>{parts(t.flagged, t.oldestShort)}</span>
            </p>
          </div>
          <Link href="/app/approvals" className={styles.stripButton} aria-label={t.reviewAll}>
            <span className={styles.wideOnly}>{t.reviewAll}</span>
            <span className={styles.phoneOnly}>{t.review}</span>
            <Icon path={ARROW} size={14} strokeWidth={2.4} />
          </Link>
        </div>
      ) : null}
    </>
  );
}
