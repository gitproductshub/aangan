'use client';

import { useCallback, useEffect, useState } from 'react';
import { Badge, type BadgeTone } from '../../../components/Chip';
import { Icon } from '../../../components/icons';
import { useMessages } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { dateText, timeText } from '../../../lib/date';
import { NOTE, PHONE } from '../../../lib/page-icons';
import { WHATSAPP } from '../_enquiry/ContactLinks';
import property from '../_property/Property.module.css';
import styles from './Care.module.css';
import type { Talk, TalkKind } from './care-types';
import { CallCard, NoteCard } from './TalkCards';

const MARK: Record<TalkKind, string> = { NOTE, CALL: PHONE, WHATSAPP };
const TONE: Record<NonNullable<Talk['result']>, BadgeTone> = { TALKED: 'info', LATER: 'warn', INTERESTED: 'ok', NO: 'off' };
const PAGE = 10;

/** Notes and calls about one member (P7 "Call / WhatsApp + nateeja", "Member par note"): the newest first, read by the team only. `called`: he just tapped Call or WhatsApp, so the card to write it down opens. */
export function Talks({ id, called = false, onCalled }: { id: string; called?: boolean; onCalled?: () => void }) {
  const t = useMessages().care;
  const [list, setList] = useState<Talk[] | null>(null);
  const [total, setTotal] = useState(0);
  const [writing, setWriting] = useState<'note' | 'call' | null>(null);
  const load = useCallback(
    async (after?: string) => {
      const res = await api<{ items: Talk[]; total: number }>(`/care/members/${id}/talks?limit=${PAGE}${after ? `&cursor=${after}` : ''}`);
      if (!res.ok) return;
      setList((l) => (after ? [...(l ?? []), ...res.data.items] : res.data.items));
      setTotal(res.data.total);
    },
    [id],
  );
  useEffect(() => void load(), [load]);
  const open = called ? 'call' : writing;
  const close = () => {
    setWriting(null);
    onCalled?.();
  };
  return (
    <section className={`${property.card} ${property.part}`} aria-label={t.talks}>
      <h2 className={property.partTitle}>{t.talks}</h2>
      <p className={styles.quiet}>{t.talksSub}</p>
      <div className={styles.two}>
        <button type="button" className={property.act} onClick={() => setWriting('note')}>
          {t.addNote}
        </button>
        <button type="button" className={`${property.act} ${property.first}`} onClick={() => setWriting('call')}>
          {t.addCall}
        </button>
      </div>
      {list?.length === 0 ? <p className={styles.quiet}>{t.talksNone}</p> : null}
      {list?.length ? (
        <ul className={styles.talks}>
          {list.map((l) => (
            <li key={l.id}>
              <span className={styles.mark} aria-hidden="true">
                <Icon path={MARK[l.kind]} size={18} strokeWidth={1.9} />
              </span>
              <div>
                <div className={styles.line}>
                  <b>{t.kinds[l.kind]}</b>
                  {l.result ? <Badge tone={TONE[l.result]}>{t.results[l.result]}</Badge> : null}
                </div>
                {l.words ? <p className={styles.words}>{l.words}</p> : null}
                {l.againOn ? <p className={styles.again}>{fill(t.againOn, { d: dateText(l.againOn) })}</p> : null}
                <p className={styles.by}>{[l.by, `${dateText(l.at)}, ${timeText(l.at)}`].filter(Boolean).join(' · ')}</p>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
      {list && list.length < total ? (
        <button type="button" className={`${property.act} ${styles.older}`} onClick={() => void load(list.at(-1)?.id)}>
          {t.older}
        </button>
      ) : null}
      {open === 'note' ? <NoteCard id={id} onClose={close} onDone={() => void load()} /> : null}
      {open === 'call' ? <CallCard id={id} onClose={close} onDone={() => void load()} /> : null}
    </section>
  );
}
