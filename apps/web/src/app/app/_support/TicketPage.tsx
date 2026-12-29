'use client';

import { isTicketText, LIMITS } from '@aangan/validation';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Button } from '../../../components/Button';
import { Badge } from '../../../components/Chip';
import { EmptyState } from '../../../components/EmptyState';
import { Icon } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { OneLine } from '../../../components/OneLine';
import { useMessages } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { TextArea } from '../../../components/TextArea';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { dateText, timeText } from '../../../lib/date';
import { REFRESH_EVENT } from '../../../lib/live';
import { STAR } from '../../../lib/page-icons';
import { useUnfinished } from '../../../lib/unfinished';
import { Fact } from '../_admin/InfoCard';
import { useRefresh } from '../_admin/useRefresh';
import enquiry from '../_enquiry/Enquiry.module.css';
import find from '../_find/Find.module.css';
import help from '../_help/Help.module.css';
import property from '../_property/Property.module.css';
import { PictureRow } from './PictureRow';
import styles from './Support.module.css';
import { eventOf, type Ticket, TICKET_TONE, ticketWrong } from './support-types';
import { TicketTalk } from './TicketTalk';
import { usePictures } from './usePictures';

const FIVE = [1, 2, 3, 4, 5];

/** One ticket of his: everything that was said, his answer, and the stars once it is solved. */
export function TicketPage({ id }: { id: string }) {
  const t = useMessages().support;
  const common = useMessages().common;
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [failed, setFailed] = useState<'gone' | 'load' | null>(null);
  const load = useCallback(async () => {
    const res = await api<Ticket>(`/my-tickets/${id}`);
    setFailed(res.ok ? null : res.status === 404 || res.status === 400 ? 'gone' : 'load');
    if (res.ok) setTicket(res.data);
  }, [id]);
  useRefresh(load);
  const unread = ticket?.unread ?? false;
  useEffect(() => {
    if (unread) void api(`/my-tickets/${id}/seen`, { method: 'POST', body: {} }).then((res) => res.ok && window.dispatchEvent(new Event(REFRESH_EVENT)));
  }, [unread, id]);

  if (failed === 'gone')
    return (
      <EmptyState
        title={t.gone}
        sub={t.goneSub}
        action={
          <Link href="/app/my-tickets" className={find.goFind}>
            {t.mine}
          </Link>
        }
      />
    );
  if (!ticket) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={4} label={common.loading} />;
  const over = ticket.status === 'SOLVED' || ticket.status === 'CLOSED';
  return (
    <div className={styles.one}>
      <section className={`${property.card} ${property.part}`} aria-label={fill(t.number, { n: ticket.number })}>
        <TicketTalk list={ticket.list} name={(m) => (m.mine ? t.you : t.team)} happened={(m) => eventOf(t, m)} />
        <Answer key={ticket.list.length} ticket={ticket} over={over} onDone={load} />
      </section>
      <div className={enquiry.column}>
        {over && ticket.stars === null ? <Stars id={id} onDone={load} /> : null}
        <section className={`${property.card} ${property.part}`}>
          <div className={styles.head}>
            <h2 className={property.partTitle}>{fill(t.number, { n: ticket.number })}</h2>
            <Badge tone={TICKET_TONE[ticket.status]}>{t.states[ticket.status]}</Badge>
          </div>
          <dl className={styles.facts}>
            <Fact label={t.about}>{t.kinds[ticket.category]}</Fact>
            <Fact label={t.since}>{dateText(ticket.at)}</Fact>
            {ticket.answerBy ? <Fact label={t.answerBy}>{`${dateText(ticket.answerBy)}, ${timeText(ticket.answerBy)}`}</Fact> : null}
          </dl>
        </section>
      </div>
    </div>
  );
}

function Answer({ ticket, over, onDone }: { ticket: Ticket; over: boolean; onDone: () => Promise<void> }) {
  const t = useMessages().support;
  const toast = useToast();
  const [words, setWords] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pictures = usePictures();
  useUnfinished(words.trim() !== '' || pictures.pictures.length > 0, 'page', { hold: busy });
  const send = async () => {
    setBusy(true);
    setError(null);
    const res = await api<{ messageId: string }>(`/my-tickets/${ticket.id}/reply`, { method: 'POST', body: { words: words.trim() } });
    if (!res.ok) {
      setBusy(false);
      return setError(ticketWrong(t, res.error.code));
    }
    const all = await pictures.send(ticket.id, res.data.messageId);
    setWords('');
    pictures.clear();
    setBusy(false);
    toast(all ? t.replySent : t.someFailed);
    await onDone();
  };
  return (
    <div className={styles.answer}>
      <TextArea label={t.replyLabel} help={over ? t.replyAgain : undefined} rows={3} style={{ minHeight: 88 }} value={words} placeholder={t.replyPh} maxLength={LIMITS.ticketWords} autoComplete="off" disabled={busy} onChange={(e) => setWords(e.target.value)} />
      {ticket.pictures ? <PictureRow pictures={pictures} disabled={busy} /> : <p className={styles.hint}>{t.noPicture}</p>}
      {error ? <OneLine>{error}</OneLine> : null}
      <Button fullWidth disabled={!isTicketText(words) || busy} aria-busy={busy} onClick={() => void send()}>
        {t.send}
      </Button>
    </div>
  );
}

/** "Did we help you?": one tap; words only if he likes. */
function Stars({ id, onDone }: { id: string; onDone: () => Promise<void> }) {
  const { support: t, help: words } = useMessages();
  const toast = useToast();
  const [stars, setStars] = useState(0);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  useUnfinished(text.trim() !== '', 'page', { hold: busy });
  const send = async () => {
    setBusy(true);
    const res = await api(`/my-tickets/${id}/rate`, { method: 'POST', body: { stars, ...(text.trim() && { words: text.trim() }) } });
    setText('');
    await onDone();
    setBusy(false);
    toast(res.ok ? t.rated : ticketWrong(t, res.error.code));
  };
  return (
    <section className={`${property.card} ${property.part}`} aria-busy={busy}>
      <h3 className={property.partTitle}>{t.rate}</h3>
      <p className={property.nowText}>{t.rateSub}</p>
      <div role="group" aria-label={t.rate} className={help.fiveStars}>
        {FIVE.map((n) => (
          <button key={n} type="button" aria-label={fill(words.rate.star, { n })} aria-pressed={n === stars} data-on={n <= stars || undefined} disabled={busy} onClick={() => setStars(n)}>
            <Icon path={STAR} size={30} strokeWidth={1.6} />
          </button>
        ))}
      </div>
      {stars > 0 ? (
        <div className={styles.answer}>
          <TextArea label={t.rateWords} rows={2} style={{ minHeight: 72 }} value={text} maxLength={LIMITS.note} autoComplete="off" disabled={busy} onChange={(e) => setText(e.target.value)} />
          <Button fullWidth disabled={busy} aria-busy={busy} onClick={() => void send()}>
            {t.rateSend}
          </Button>
        </div>
      ) : null}
    </section>
  );
}
