'use client';

import { isTicketText, LIMITS } from '@aangan/validation';
import { useEffect, useState } from 'react';
import { Button } from '../../../components/Button';
import { Chip, ChipGroup } from '../../../components/Chip';
import { OneLine } from '../../../components/OneLine';
import { OptionGroup } from '../../../components/OptionGroup';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SelectBox } from '../../../components/SelectBox';
import { TextArea } from '../../../components/TextArea';
import { useToast } from '../../../components/Toast';
import { LOCALES, type Locale } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { useUnfinished } from '../../../lib/unfinished';
import { PictureRow } from '../_support/PictureRow';
import support from '../_support/Support.module.css';
import { usePictures } from '../_support/usePictures';
import { type After, type TeamTicket, ticketError } from './ticket-types';
import styles from './Tickets.module.css';

interface ReadyReply {
  id: string;
  category: string | null;
  name: Record<Locale, string>;
  words: Record<Locale, string>;
}
const AFTERS: After[] = ['WAITING', 'OPEN', 'SOLVED'];
const SHORT: Record<Locale, string> = { en: 'EN', hi: 'हिं', gu: 'ગુ' };

/** What the team writes: an answer to the member, with ready replies in his language, or a note that only the team reads (P7). */
export function AnswerBox({ ticket, onDone }: { ticket: TeamTicket; onDone: () => Promise<void> }) {
  const { messages, locale } = usePreferences();
  const { tickets: t, support: s } = messages;
  const toast = useToast();
  /** Without an account, or after it closed, nothing reaches him. */
  const reaches = ticket.member !== null && !ticket.gone && ticket.status !== 'CLOSED';
  const [kind, setKind] = useState<'answer' | 'note'>(reaches ? 'answer' : 'note');
  const [language, setLanguage] = useState<Locale>(locale);
  const [replies, setReplies] = useState<ReadyReply[]>([]);
  const [words, setWords] = useState('');
  const [after, setAfter] = useState<After>('WAITING');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pictures = usePictures('/tickets');
  useUnfinished(words.trim() !== '' || pictures.pictures.length > 0, 'page', { hold: busy });
  useEffect(() => {
    if (reaches) void api<ReadyReply[]>('/tickets/replies').then((res) => res.ok && setReplies(res.data));
  }, [reaches]);
  const answers = reaches && kind === 'answer';
  /** Those for this kind of problem first. */
  const ready = [...replies.filter((r) => r.category === ticket.category), ...replies.filter((r) => r.category === null)];
  const put = (id: string) => {
    const reply = replies.find((r) => r.id === id)?.words[language];
    if (reply) setWords((now) => (now.trim() ? `${now.trimEnd()}\n\n${reply}` : reply).slice(0, LIMITS.ticketWords));
  };
  const send = async () => {
    setBusy(true);
    setError(null);
    const res = await api<{ messageId: string }>(`/tickets/${ticket.id}/${answers ? 'answer' : 'note'}`, { method: 'POST', body: { words: words.trim(), ...(answers && { after }) } });
    if (!res.ok) {
      setBusy(false);
      setError(ticketError(t, res.error.code));
      return;
    }
    const all = await pictures.send(ticket.id, res.data.messageId);
    setWords('');
    pictures.clear();
    setBusy(false);
    toast(!all ? t.someFailed : answers ? t.sent : t.kept);
    await onDone();
  };
  return (
    <div className={support.answer}>
      {reaches ? (
        <OptionGroup
          label={t.answer}
          options={[
            { value: 'answer', label: t.answer },
            { value: 'note', label: t.note },
          ]}
          value={kind}
          onChange={setKind}
        />
      ) : null}
      {answers ? (
        <div className={styles.ready}>
          <SelectBox className={styles.select} label={t.ready} text={t.ready} value="" options={[{ value: '', label: t.ready }, ...ready.map((r) => ({ value: r.id, label: r.name[language] }))]} onChange={put} />
          <OptionGroup look="compact" label={messages.common.language} options={LOCALES.map((l) => ({ value: l, label: SHORT[l] }))} value={language} onChange={setLanguage} />
        </div>
      ) : null}
      <div className={answers ? undefined : styles.noteBox}>
        <TextArea label={answers ? t.answer : t.note} placeholder={answers ? t.answerPh : t.notePh} rows={3} style={{ minHeight: 110 }} value={words} maxLength={LIMITS.ticketWords} autoComplete="off" disabled={busy} onChange={(e) => setWords(e.target.value)} />
      </div>
      <PictureRow pictures={pictures} disabled={busy} />
      {answers ? (
        <div>
          <p className={support.label}>{t.after}</p>
          <ChipGroup label={t.after}>
            {AFTERS.map((a) => (
              <Chip key={a} selected={after === a} disabled={busy} onClick={() => setAfter(a)}>
                {t.afters[a]}
              </Chip>
            ))}
          </ChipGroup>
        </div>
      ) : null}
      {error ? <OneLine>{error}</OneLine> : null}
      <Button fullWidth disabled={!isTicketText(words) || busy} aria-busy={busy} onClick={() => void send()}>
        {answers ? t.send : t.keep}
      </Button>
      {reaches ? null : <p className={support.hint}>{ticket.gone ? t.closedAccount : ticket.member ? s.replyAgain : t.noAccountSub}</p>}
    </div>
  );
}
