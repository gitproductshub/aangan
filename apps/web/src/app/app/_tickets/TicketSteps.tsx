'use client';

import { isTicketText, LIMITS } from '@aangan/validation';
import { useState } from 'react';
import { Badge } from '../../../components/Chip';
import { Button } from '../../../components/Button';
import { OptionGroup } from '../../../components/OptionGroup';
import { useMessages } from '../../../components/PreferencesProvider';
import { TextArea } from '../../../components/TextArea';
import { TextField } from '../../../components/TextField';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { dateText } from '../../../lib/date';
import { SECTION_ICON } from '../../../lib/panel-nav';
import { endUnfinished } from '../../../lib/unfinished';
import { DialogFrame } from '../_admin/DialogFrame';
import support from '../_support/Support.module.css';
import { TICKET_TONE } from '../_support/support-types';
import { type SentTo, type TeamTicket, ticketError } from './ticket-types';
import styles from './Tickets.module.css';

const TO: SentTo[] = ['ADMIN', 'DEVELOPER'];

export interface Step {
  id: string;
  onClose: () => void;
  onDone: () => Promise<void>;
}
/** One step with a ticket: sent, the card closes, the page is fresh, one short message. */
export function useStep(done: string, onClose: () => void) {
  const { tickets: t } = useMessages();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const go = async <T,>(path: string, body: object, after: (data: T) => Promise<void> | void) => {
    setBusy(true);
    setError(null);
    const res = await api<T>(path, { method: 'POST', body });
    if (!res.ok) {
      setBusy(false);
      return setError(ticketError(t, res.error.code));
    }
    await endUnfinished();
    onClose();
    toast(done);
    await after(res.data);
  };
  return { busy, error, go };
}

/** "Escalate" (P7): Super Admin or the developer has to look at it, with a word why. It stays with whoever has it. */
export function SendOn({ id, onClose, onDone }: Step) {
  const { tickets: t } = useMessages();
  const [to, setTo] = useState<SentTo>('ADMIN');
  const [words, setWords] = useState('');
  const { busy, error, go } = useStep(t.sentOn, onClose);
  return (
    <DialogFrame title={t.sendOnTitle} icon={SECTION_ICON.tickets} busy={busy} error={error} onClose={onClose}>
      <div className={styles.form}>
        <div>
          <p className={support.label}>{t.sendOnTo}</p>
          <OptionGroup label={t.sendOnTo} options={TO.map((v) => ({ value: v, label: t.sentTo[v] }))} value={to} onChange={setTo} />
        </div>
        <TextArea label={t.sendOnWhy} placeholder={t.sendOnWhyPh} rows={3} style={{ minHeight: 88 }} value={words} maxLength={LIMITS.ticketWords} autoComplete="off" disabled={busy} onChange={(e) => setWords(e.target.value)} />
        <Button fullWidth disabled={!isTicketText(words) || busy} aria-busy={busy} onClick={() => void go(`/tickets/${id}/send-on`, { to, words: words.trim() }, onDone)}>
          {t.sendOn}
        </Button>
        <p className={support.hint}>{t.sendOnSub}</p>
      </div>
    </DialogFrame>
  );
}

/** What was found, back to whoever has the ticket. */
export function LookedAt({ id, onClose, onDone }: Step) {
  const { tickets: t } = useMessages();
  const [words, setWords] = useState('');
  const { busy, error, go } = useStep(t.backDone, onClose);
  return (
    <DialogFrame title={t.lookedTitle} icon={SECTION_ICON.tickets} busy={busy} error={error} onClose={onClose}>
      <div className={styles.form}>
        <TextArea label={t.lookedWords} rows={3} style={{ minHeight: 88 }} value={words} maxLength={LIMITS.ticketWords} autoComplete="off" disabled={busy} onChange={(e) => setWords(e.target.value)} />
        <Button fullWidth disabled={!isTicketText(words) || busy} aria-busy={busy} onClick={() => void go(`/tickets/${id}/send-on`, { to: null, words: words.trim() }, onDone)}>
          {t.back}
        </Button>
        <p className={support.hint}>{t.lookedSub}</p>
      </div>
    </DialogFrame>
  );
}

/** A duplicate (P7): this one goes on in another ticket of the same person, chosen from his open ones or by its number. */
export function Merge({ ticket, onClose, onDone }: { ticket: TeamTicket; onClose: () => void; onDone: (into: string) => void }) {
  const { tickets: t, support: s } = useMessages();
  const open = ticket.otherList.filter((o) => o.status !== 'CLOSED');
  const [chosen, setChosen] = useState<number | null>(open.length === 1 ? (open[0]?.number ?? null) : null);
  const [typed, setTyped] = useState('');
  const { busy, error, go } = useStep(t.merged, onClose);
  const number = typed ? Number(typed) : chosen;
  return (
    <DialogFrame title={t.mergeTitle} icon={SECTION_ICON.tickets} busy={busy} error={error} onClose={onClose}>
      <div className={styles.form}>
        <p className={styles.mergeSub}>{t.mergeSub}</p>
        {open.length > 0 ? (
          <div role="radiogroup" aria-label={t.mergeWhich} className={styles.pick}>
            <p className={support.label}>{t.mergeWhich}</p>
            {open.map((o, i) => (
              <button
                key={o.id}
                type="button"
                role="radio"
                // The card opens with this in focus, so the keyboard of a phone stays away.
                data-first={i === 0 || undefined}
                aria-checked={!typed && chosen === o.number}
                disabled={busy}
                onClick={() => {
                  setChosen(o.number);
                  setTyped('');
                }}
              >
                <span>
                  <b>{`${fill(s.number, { n: o.number })} · ${s.kinds[o.category]}`}</b>
                  <small>{dateText(o.at)}</small>
                </span>
                <Badge tone={TICKET_TONE[o.status]}>{t.states[o.status]}</Badge>
              </button>
            ))}
          </div>
        ) : ticket.member ? (
          <p className={support.hint}>{t.mergeNone}</p>
        ) : null}
        <TextField label={open.length > 0 ? t.mergeOther : t.mergeNumber} value={typed} inputMode="numeric" maxLength={9} autoComplete="off" disabled={busy} onChange={(e) => setTyped(e.target.value.replace(/\D/g, ''))} />
        <Button fullWidth disabled={!number || number === ticket.number || busy} aria-busy={busy} onClick={() => void go<{ id: string }>(`/tickets/${ticket.id}/merge`, { number }, ({ id }) => onDone(id))}>
          {t.mergeGo}
        </Button>
      </div>
    </DialogFrame>
  );
}
