'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import type { Messages } from '../../../i18n/en';
import { api } from '../../../lib/api';
import { ALERT } from '../_admin/MemberRows';
import { DeleteDraft } from './DeleteDraft';
import styles from './Property.module.css';
import { failText } from './property-errors';
import { isFull, type ListingLine, type MySummary, placeOf, type Sent, titleOf, wordsFor } from './property-types';
import { Act } from './PropertyView';

export const SEND = 'M10 14L21 3M21 3l-6.5 18a.55.55 0 0 1-1 0L10 14l-7-3.5a.55.55 0 0 1 0-1z';

/** "Send" of a complete draft, from Home or its own page. */
export function useSend(reload: () => Promise<void>): { send: (listing: ListingLine) => Promise<void>; sending: boolean } {
  const { messages } = usePreferences();
  const toast = useToast();
  const [sending, setSending] = useState(false);
  const send = async (listing: ListingLine) => {
    if (sending) return;
    setSending(true);
    const res = await api<{ status: Sent }>(`/my-listings/${listing.id}/send`, { method: 'POST', body: {} });
    await reload();
    setSending(false);
    const t = wordsFor(messages.property, listing);
    toast(!res.ok ? failText(res.error.code, messages) : res.data.status === 'LIVE' ? t.againDone : t.sentToast);
  };
  return { send, sending };
}

/** How it stands with a property that is written for somebody else (Phase 3.9). */
export function helpingText({ name, state }: NonNullable<ListingLine['helping']>, complete: boolean, { agreement, property }: Messages): { title: string; sub: string } {
  const t = agreement.draft;
  const [title, sub] = state === 'SENT' ? [t.waits, t.waitsSub] : state === 'CLOSED' ? [t.closed, t.closedSub] : complete ? [t.ready, t.readySub] : [t.forWho, property.limit.halfSub];
  return { title: fill(title, { n: name }), sub: fill(sub, { n: name }) };
}

/** Said before anything is filled in: it will stay a draft. */
export function PlacesFull({ most, text }: { most: number; /** Said to staff who write it for him. */ text?: string }) {
  const t = usePreferences().messages.property.limit;
  return (
    <p className={styles.full} role="note">
      <Icon path={ALERT} size={18} />
      {text ?? fill(t.start, { n: most })}
    </p>
  );
}

/**
 * On top of Home (owner, 25/12/2026): a card for every property that is not sent yet, with a softly pulsing orange mark, until it is sent or
 * deleted. Half filled in, complete without a free place, or complete and a place is open now.
 */
export function Drafts({ summary, reload }: { summary: MySummary | null; reload: () => Promise<void> }) {
  const { messages, locale } = usePreferences();
  const { send, sending } = useSend(reload);
  if (!summary || summary.drafts.length === 0) return null;
  const full = isFull(summary);
  return (
    <ul className={styles.drafts} aria-label={messages.property.limit.list}>
      {summary.drafts.map((l) => {
        const t = wordsFor(messages.property, l);
        const ready = l.complete && !full && !l.helping;
        const name = [titleOf(l, t, locale), placeOf(l, locale)].filter(Boolean).join(', ');
        const forWho = l.helping && helpingText(l.helping, l.complete, messages);
        const [state, sub] = forWho ? [forWho.title, forWho.sub] : !l.complete ? [t.limit.half, t.limit.halfSub] : full ? [t.limit.title, t.limit.reason] : [t.limit.ready, t.limit.readySub];
        return (
          <li key={l.id} className={`${styles.card} ${styles.draft}`}>
            <div className={styles.draftRow}>
              <Link href={l.complete ? `/app/listings/${l.id}` : `/app/listings/${l.id}/edit`} className={styles.draftLink}>
                <span className={styles.pulse} aria-hidden="true" />
                <span className={styles.draftText}>
                  <span className={styles.draftState}>{state}</span>
                  <b>{name}</b>
                  <span>{sub}</span>
                </span>
                <span className={styles.draftGo}>
                  <Icon path={ICON.chevronRight} size={18} strokeWidth={2.4} />
                </span>
              </Link>
              {l.helping?.state === 'SENT' ? null : <DeleteDraft id={l.id} name={name} onGone={reload} />}
            </div>
            {ready ? <Act icon={SEND} text={t.send} first disabled={sending} onClick={() => void send(l)} /> : null}
          </li>
        );
      })}
    </ul>
  );
}
