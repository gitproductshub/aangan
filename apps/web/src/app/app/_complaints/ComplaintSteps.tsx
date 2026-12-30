'use client';

import { COMPLAINT_KINDS, type ComplaintEnd, type ComplaintKind, isTicketText, LIMITS } from '@aangan/validation';
import { useRouter } from 'next/navigation';
import { useCallback, useState } from 'react';
import { Button } from '../../../components/Button';
import { Chip, ChipGroup } from '../../../components/Chip';
import { useMessages, usePreferences } from '../../../components/PreferencesProvider';
import { SelectBox } from '../../../components/SelectBox';
import { TextArea } from '../../../components/TextArea';
import { useToast } from '../../../components/Toast';
import { api } from '../../../lib/api';
import { SECTION_ICON } from '../../../lib/panel-nav';
import { endUnfinished } from '../../../lib/unfinished';
import admin from '../_admin/Admin.module.css';
import { DialogFrame } from '../_admin/DialogFrame';
import { ReasonDialog } from '../_admin/ReasonDialog';
import care from '../_care/Care.module.css';
import { useStaffDays } from '../member-context';
import support from '../_support/Support.module.css';
import tickets from '../_tickets/Tickets.module.css';
import type { TeamTicket } from '../_tickets/ticket-types';
import { complaintError, type ComplaintFull } from './complaint-types';
import { type Whom, WhomFields } from './WhomFields';


/** One decision: what goes to the one it is about, the days, a word to who complained, and the reason for the change log. */
export function DecideDialog({ one, end, ratingId, onClose, onDone }: { one: ComplaintFull; end: ComplaintEnd; ratingId?: string; onClose: () => void; onDone: () => Promise<void> }) {
  const t = useMessages().complaints;
  const toast = useToast();
  const [warning, setWarning] = useState('');
  const [answer, setAnswer] = useState('');
  const [days, setDays] = useState<number>();
  const staffDays = useStaffDays();
  const words = answer.trim();
  const [title = '', sub = ''] = t.steps[end];
  return (
    <ReasonDialog
      title={title}
      sub={sub}
      button={t.go[end]}
      danger={end === 'HIDDEN' || end === 'SUSPENDED'}
      blocked={(end === 'WARNED' && !isTicketText(warning)) || (end === 'SUSPENDED' && days === undefined) || (words !== '' && !isTicketText(words))}
      send={(reason) => api(`/complaints/${one.id}/decide`, { method: 'POST', body: { outcome: end, reason, ...(end === 'WARNED' && { warning: warning.trim() }), ...(end === 'SUSPENDED' && { days }), ...(ratingId && { ratingId }), ...(words && { answer: words }) } })}
      onClose={onClose}
      onDone={() => {
        onClose();
        toast(t.done[end]);
        void onDone();
      }}
    >
      {end === 'WARNED' ? (
        <>
          <SelectBox className={admin.readyList} label={t.ready} text={t.ready} value="" options={[{ value: '', label: t.ready }, ...t.warnings.map((w) => ({ value: w, label: w }))]} onChange={(text) => text && setWarning(text)} />
          <TextArea label={t.warning} rows={3} style={{ minHeight: 84 }} value={warning} maxLength={LIMITS.ticketWords} autoComplete="off" onChange={(e) => setWarning(e.target.value)} />
        </>
      ) : null}
      {end === 'SUSPENDED' ? (
        <div className={care.days}>
          <p className={support.label}>{t.days}</p>
          <ChipGroup label={t.days}>
            {staffDays.map((d) => (
              <Chip key={d} selected={days === d} onClick={() => setDays(d)}>
                {String(d)}
              </Chip>
            ))}
          </ChipGroup>
        </div>
      ) : null}
      <TextArea label={t.answer} help={t.answerSub} rows={2} style={{ minHeight: 64 }} value={answer} maxLength={LIMITS.ticketWords} autoComplete="off" onChange={(e) => setAnswer(e.target.value)} />
    </ReasonDialog>
  );
}

interface Card {
  id: string;
  onClose: () => void;
  onDone: () => Promise<void> | void;
}
/** One step of a work card: sent, it closes, one short message. */
function useSend(done: string, onClose: () => void) {
  const t = useMessages().complaints;
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const send = async <T,>(path: string, body: object, after: (data: T) => Promise<void> | void) => {
    setBusy(true);
    setError(null);
    const res = await api<T>(path, { method: 'POST', body });
    if (!res.ok) {
      setBusy(false);
      return setError(complaintError(t, res.error.code));
    }
    await endUnfinished();
    onClose();
    toast(done);
    await after(res.data);
  };
  return { busy, error, send };
}

/** Too big for staff: Super Admin decides (P7 "escalate"). */
export function SendOnCard({ id, onClose, onDone }: Card) {
  const t = useMessages().complaints;
  const [words, setWords] = useState('');
  const { busy, error, send } = useSend(t.sentDone, onClose);
  return (
    <DialogFrame title={t.steps.SEND[0] ?? ''} icon={SECTION_ICON.approvals} busy={busy} error={error} onClose={onClose}>
      <div className={tickets.form}>
        <TextArea label={t.sendWhy} rows={3} style={{ minHeight: 88 }} value={words} maxLength={LIMITS.ticketWords} autoComplete="off" disabled={busy} onChange={(e) => setWords(e.target.value)} />
        <Button fullWidth disabled={!isTicketText(words) || busy} aria-busy={busy} onClick={() => void send(`/complaints/${id}/send-on`, { words: words.trim() }, onDone)}>
          {t.send}
        </Button>
        <p className={support.hint}>{t.steps.SEND[1]}</p>
      </div>
    </DialogFrame>
  );
}

/** Whom it is about, when the member did not say it. */
export function WhoCard({ id, onClose, onDone }: Card) {
  const t = useMessages().complaints;
  const [whom, setWhom] = useState<Whom>();
  const { busy, error, send } = useSend(t.whoDone, onClose);
  return (
    <DialogFrame title={t.sayWho} icon={SECTION_ICON.members} busy={busy} error={error} onClose={onClose}>
      <div className={tickets.form}>
        <WhomFields busy={busy} onFound={useCallback((next: Whom | undefined) => setWhom(next), [])} />
        <Button fullWidth disabled={!whom || busy} aria-busy={busy} onClick={() => void send(`/complaints/${id}/about`, whom ?? {}, onDone)}>
          {t.save}
        </Button>
      </div>
    </DialogFrame>
  );
}

/** What was told in a ticket goes into the queue of the complaints. */
export function MakeComplaint({ ticket, onClose }: { ticket: TeamTicket; onClose: () => void }) {
  const { messages } = usePreferences();
  const t = messages.complaints;
  const router = useRouter();
  const kinds = COMPLAINT_KINDS.filter((k) => (k === 'LISTING' ? ticket.listing !== null : k === 'RATING' ? ticket.member !== null : true));
  const [kind, setKind] = useState<ComplaintKind | null>(null);
  const [whom, setWhom] = useState<Whom>();
  const { busy, error, send } = useSend(t.made, onClose);
  const found = useCallback((next: Whom | undefined) => setWhom(next), []);
  const asks = kind === 'SPAM' || kind === 'BEHAVIOUR';
  return (
    <DialogFrame title={t.make} icon={SECTION_ICON.tickets} busy={busy} error={error} onClose={onClose}>
      <div className={tickets.form}>
        <div>
          <p className={support.label}>{t.what}</p>
          <ChipGroup label={t.what}>
            {kinds.map((k) => (
              <Chip key={k} selected={kind === k} disabled={busy} onClick={() => setKind(k)}>
                {t.kinds[k]}
              </Chip>
            ))}
          </ChipGroup>
        </div>
        {asks ? <WhomFields busy={busy} onFound={found} /> : null}
        <Button fullWidth disabled={!kind || busy} aria-busy={busy} onClick={() => void send<{ id: string }>('/complaints', { ticketId: ticket.id, kind, ...(asks && whom) }, ({ id }) => router.push(`/app/complaints/${id}`))}>
          {asks && !whom ? t.saveNobody : t.save}
        </Button>
        <p className={support.hint}>{t.makeSub}</p>
      </div>
    </DialogFrame>
  );
}
