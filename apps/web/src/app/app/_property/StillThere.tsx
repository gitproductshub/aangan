'use client';

import Link from 'next/link';
import { useCallback, useState } from 'react';
import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { dateText } from '../../../lib/date';
import { TICK } from '../_admin/ControlTable';
import { CLOCK } from '../_admin/MembersTop';
import { useRefresh } from '../_admin/useRefresh';
import { AskCard } from './AskCard';
import { failText } from './property-errors';
import styles from './Property.module.css';
import { type ListingLine, type MySummary, placeOf, titleOf, wordsFor } from './property-types';
import { Act } from './PropertyView';

export const REDO = 'M20 11a8.1 8.1 0 0 0-15.5-2M4 5v4h4M4 13a8.1 8.1 0 0 0 15.5 2M20 19v-4h-4';

type Quick = (id: string, what: string, done: string, body?: object) => Promise<void>;

/** One tap that is done at once: the answer, renew, "offer in talks". */
export function useOwnerAct(reload: () => Promise<void>): { act: Quick; busy: boolean } {
  const { messages } = usePreferences();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const act: Quick = async (id, what, done, body = {}) => {
    if (busy) return;
    setBusy(true);
    const res = await api(`/my-listings/${id}/${what}`, { method: 'POST', body });
    await reload();
    setBusy(false);
    toast(res.ok ? done : failText(res.error.code, messages));
  };
  return { act, busy };
}

/** "Still available?" every 15 days, or "Renew" in the last week (V3-6, V3-7). `named`: also which property. */
export function StillThereCard({ listing, busy, onAct, named }: { listing: ListingLine; busy: boolean; onAct: Quick; named?: boolean }) {
  const { messages, locale } = usePreferences();
  const t = wordsFor(messages.property, listing);
  const [sold, setSold] = useState(false);
  const { id, ask, status } = listing;
  const over = status === 'EXPIRED';
  const sub = ask ? (status === 'HIDDEN' ? t.ask.hidden : fill(t.ask.sub, { d: dateText(listing.hiddenFrom ?? '') })) : fill(over ? t.now.EXPIRED.sub : t.renew.sub, { d: dateText(listing.liveUntil ?? '') });
  return (
    <section className={`${styles.card} ${styles.part} ${styles.still}`} aria-busy={busy}>
      <div className={styles.stillHead}>
        <span className={styles.stillMark}>
          <Icon path={CLOCK} size={20} />
        </span>
        <div className={styles.stillText}>
          <h3 className={styles.partTitle}>{ask ? t.ask.title : over ? t.renew.over : t.renew.title}</h3>
          {named ? (
            <Link href={`/app/listings/${id}`} className={styles.stillName}>
              {[titleOf(listing, t, locale), placeOf(listing, locale)].filter(Boolean).join(', ')}
              <Icon path={ICON.chevronRight} size={14} strokeWidth={2.4} />
            </Link>
          ) : null}
          <p className={styles.nowText}>{sub}</p>
        </div>
      </div>
      <div className={styles.stillActs}>
        {ask ? (
          <>
            <Act icon={TICK} text={t.ask.yes} first onClick={() => void onAct(id, 'available', t.ask.thanks)} />
            <Act icon={ICON.close} text={t.ask.sold} onClick={() => setSold(true)} />
          </>
        ) : (
          <Act icon={REDO} text={t.renew.button} first onClick={() => void onAct(id, 'renew', t.renew.done)} />
        )}
      </div>
      {sold ? (
        <AskCard
          {...t.soldAsk}
          button={t.markSold}
          yes={async () => {
            await onAct(id, 'sold', t.soldDone);
            setSold(false);
            return null;
          }}
          onClose={() => setSold(false)}
        />
      ) : null}
    </section>
  );
}

/** What the tabs, the free places and the questions show; asked again after every change. */
export function useMySummary(on = true): { summary: MySummary | null; reload: () => Promise<void> } {
  const [summary, setSummary] = useState<MySummary | null>(null);
  const reload = useCallback(async () => {
    if (!on) return;
    const res = await api<MySummary>('/my-listings/summary');
    if (res.ok) setSummary(res.data);
  }, [on]);
  useRefresh(reload);
  return { summary, reload };
}

/** On Home and over "My property": every property that waits for an answer; nothing when none does. */
export function StillThere({ summary, reload }: { summary: MySummary | null; reload: () => Promise<void> }) {
  const { act, busy } = useOwnerAct(reload);
  if (!summary) return null;
  // One that is asked and also ends soon stands once; the answer first.
  const waits = [...summary.ask, ...summary.renew.filter((l) => !summary.ask.some((a) => a.id === l.id))];
  if (waits.length === 0) return null;
  return (
    <div className={styles.stills}>
      {waits.map((l) => (
        <StillThereCard key={l.id} listing={l} busy={busy} onAct={act} named />
      ))}
    </div>
  );
}
