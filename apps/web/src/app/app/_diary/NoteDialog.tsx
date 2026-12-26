'use client';

import { isCallTime, isDiaryText, LIMITS } from '@aangan/validation';
import { useState } from 'react';
import { Button } from '../../../components/Button';
import { OptionGroup } from '../../../components/OptionGroup';
import { usePreferences } from '../../../components/PreferencesProvider';
import { TextArea } from '../../../components/TextArea';
import { api } from '../../../lib/api';
import { DialogFrame } from '../_admin/DialogFrame';
import enquiry from '../_enquiry/Enquiry.module.css';
import { visitText } from '../_enquiry/enquiry-types';
import { WhenPick } from '../_enquiry/WhenPick';
import { type DiaryNote, diaryWrong } from './diary-types';
import styles from './Diary.module.css';

/** What a note belongs to; both null = to nothing. */
export interface About {
  contactId: string | null;
  propertyId: string | null;
}
type Remind = 'no' | 'keep' | 'new';
const DAYS = 60;
const HOUR = 11;

/** Write a note, or change one; with a reminder it stands on Home that day. */
export function NoteDialog({ note, about, onClose, onDone, onDelete }: { note?: DiaryNote; about: About; onClose: () => void; onDone: () => void; onDelete?: () => void }) {
  const { messages } = usePreferences();
  const t = messages.diary;
  const was = note?.remindAt ?? null;
  const [text, setText] = useState(note?.text ?? '');
  const [remind, setRemind] = useState<Remind>(was ? 'keep' : 'no');
  const [at, setAt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const changed = text !== (note?.text ?? '') || remind !== (was ? 'keep' : 'no');
  const save = async () => {
    setBusy(true);
    setError(null);
    const when = remind === 'keep' ? {} : { remindAt: remind === 'new' ? at : null };
    const res = await api(note ? `/broker/diary/notes/${note.id}` : '/broker/diary/notes', { method: 'POST', body: { text, ...when, ...(note ? {} : about) } });
    if (res.ok) return onDone();
    setBusy(false);
    setError(diaryWrong(res.error.code, t.wrong));
  };
  return (
    <DialogFrame title={note ? t.noteChange : t.noteAdd} busy={busy} error={error} onClose={onClose}>
      <TextArea label={t.note} rows={4} data-first value={text} placeholder={t.notePh} maxLength={LIMITS.diaryText} autoComplete="off" onChange={(e) => setText(e.target.value)} />
      <p className={enquiry.askName}>{t.remind}</p>
      <div className={enquiry.how}>
        <OptionGroup
          label={t.remind}
          options={[...(was ? [{ value: 'keep' as Remind, label: visitText(was) }] : []), { value: 'new' as Remind, label: was ? t.otherTime : t.remindYes }, { value: 'no' as Remind, label: t.remindNo }]}
          value={remind}
          onChange={(next: Remind) => {
            setRemind(next);
            setAt(null);
          }}
        />
      </div>
      {remind === 'new' ? <WhenPick days={DAYS} ok={isCallTime} start={HOUR} onChange={setAt} /> : null}
      <Button fullWidth disabled={busy || !changed || !isDiaryText(text) || (remind === 'new' && at === null)} aria-busy={busy} onClick={() => void save()}>
        {t.save}
      </Button>
      {onDelete ? (
        <button type="button" className={styles.away} disabled={busy} onClick={onDelete}>
          {t.noteDelete}
        </button>
      ) : null}
    </DialogFrame>
  );
}
