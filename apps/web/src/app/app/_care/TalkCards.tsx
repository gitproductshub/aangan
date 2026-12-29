'use client';

import { AGAIN_DAYS, isTalkText, LIMITS, TALK_RESULTS, type TalkResult } from '@aangan/validation';
import { useState } from 'react';
import { Button } from '../../../components/Button';
import { Chip, ChipGroup } from '../../../components/Chip';
import { OptionGroup } from '../../../components/OptionGroup';
import { useMessages } from '../../../components/PreferencesProvider';
import { TextArea } from '../../../components/TextArea';
import { useToast } from '../../../components/Toast';
import { api } from '../../../lib/api';
import { NOTE, PHONE } from '../../../lib/page-icons';
import { endUnfinished } from '../../../lib/unfinished';
import { DialogFrame } from '../_admin/DialogFrame';
import support from '../_support/Support.module.css';
import tickets from '../_tickets/Tickets.module.css';

const HOW = ['CALL', 'WHATSAPP'] as const;

interface Card {
  id: string;
  onClose: () => void;
  onDone: () => void;
}
function useWrite({ id, onClose, onDone }: Card) {
  const t = useMessages().care;
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const write = async (body: object) => {
    setBusy(true);
    setError(null);
    const res = await api(`/care/members/${id}/talks`, { method: 'POST', body });
    if (!res.ok) {
      setBusy(false);
      return setError(t.failed);
    }
    await endUnfinished();
    onClose();
    toast(t.saved);
    onDone();
  };
  return { busy, error, write };
}

/** A note about a member, for the team only (P7 "Member par note"). */
export function NoteCard(card: Card) {
  const t = useMessages().care;
  const [words, setWords] = useState('');
  const { busy, error, write } = useWrite(card);
  return (
    <DialogFrame title={t.note} icon={NOTE} busy={busy} error={error} onClose={card.onClose}>
      <div className={tickets.form}>
        <TextArea label={t.noteWords} rows={4} style={{ minHeight: 110 }} value={words} maxLength={LIMITS.ticketWords} autoComplete="off" disabled={busy} onChange={(e) => setWords(e.target.value)} />
        <Button fullWidth disabled={!isTalkText(words) || busy} aria-busy={busy} onClick={() => void write({ kind: 'NOTE', words: words.trim() })}>
          {t.save}
        </Button>
        <p className={support.hint}>{t.noteHint}</p>
      </div>
    </DialogFrame>
  );
}

/** How a call or WhatsApp went (P7 "Call ka nateeja"), and when to call again. */
export function CallCard(card: Card) {
  const t = useMessages().care;
  const [kind, setKind] = useState<(typeof HOW)[number]>('CALL');
  const [result, setResult] = useState<TalkResult | null>(null);
  const [again, setAgain] = useState<number | null>(null);
  const [words, setWords] = useState('');
  const { busy, error, write } = useWrite(card);
  return (
    <DialogFrame title={t.addCall} icon={PHONE} busy={busy} error={error} onClose={card.onClose}>
      <div className={tickets.form}>
        <div>
          <p className={support.label}>{t.how}</p>
          <OptionGroup label={t.how} options={HOW.map((v) => ({ value: v, label: t.kinds[v] }))} value={kind} onChange={setKind} />
        </div>
        <div>
          <p className={support.label}>{t.result}</p>
          <ChipGroup label={t.result}>
            {TALK_RESULTS.map((r) => (
              <Chip key={r} selected={result === r} onClick={() => setResult(r)}>
                {t.results[r]}
              </Chip>
            ))}
          </ChipGroup>
        </div>
        <div>
          <p className={support.label}>{t.again}</p>
          <ChipGroup label={t.again}>
            {AGAIN_DAYS.map((d) => (
              <Chip key={d} selected={again === d} onClick={() => setAgain(again === d ? null : d)}>
                {t.againIn[`d${d}` as keyof typeof t.againIn]}
              </Chip>
            ))}
          </ChipGroup>
        </div>
        <TextArea label={t.words} rows={3} style={{ minHeight: 84 }} value={words} maxLength={LIMITS.ticketWords} autoComplete="off" disabled={busy} onChange={(e) => setWords(e.target.value)} />
        <Button fullWidth disabled={result === null || (words.trim() !== '' && !isTalkText(words)) || busy} aria-busy={busy} onClick={() => void write({ kind, result, ...(words.trim() && { words: words.trim() }), ...(again && { again }) })}>
          {t.save}
        </Button>
      </div>
    </DialogFrame>
  );
}
