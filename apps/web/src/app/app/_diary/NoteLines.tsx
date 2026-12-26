'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Badge } from '../../../components/Chip';
import { Icon } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import { api } from '../../../lib/api';
import { dateText } from '../../../lib/date';
import { REFRESH_EVENT } from '../../../lib/live';
import { TICK } from '../_admin/ControlTable';
import { callText } from '../_customers/customer-types';
import { AskCard } from '../_property/AskCard';
import { headOf } from '../_property/property-types';
import styles from './Diary.module.css';
import { type DiaryNote, diaryWrong, inWords } from './diary-types';
import { type About, NoteDialog } from './NoteDialog';
import { useRemove } from './useDiary';

const NOTHING: About = { contactId: null, propertyId: null };

/** Notes as lines: the round tick is "done", a tap on the words opens the note. `plain`: on the page of the contact or property they belong to. */
export function NoteLines({ notes, plain = false }: { notes: DiaryNote[]; plain?: boolean }) {
  const { messages, locale } = usePreferences();
  const t = messages.diary;
  const toast = useToast();
  const remove = useRemove();
  const [open, setOpen] = useState<{ note: DiaryNote; ask: 'change' | 'delete' } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const again = () => window.dispatchEvent(new Event(REFRESH_EVENT));
  const tick = async (n: DiaryNote) => {
    setBusy(n.id);
    const res = await api(`/broker/diary/notes/${n.id}/done`, { method: 'POST', body: { done: !n.doneAt } });
    setBusy(null);
    if (!res.ok) toast(diaryWrong(res.error.code, t.wrong));
    again();
  };
  return (
    <>
      <ul className={styles.notes}>
        {notes.map((n) => {
          const when = n.remindAt && !n.doneAt ? callText(n.remindAt, messages.book) : null;
          const about = plain ? null : n.contact ? { href: `/app/diary/contacts/${n.contact.id}`, text: n.contact.name } : n.property ? { href: `/app/diary/property/${n.property.id}`, text: headOf({ ...n.property, area: inWords(n.property.place) }, messages, locale) } : null;
          return (
            <li key={n.id} data-done={n.doneAt ? '' : undefined}>
              <button type="button" className={styles.tick} aria-pressed={n.doneAt !== null} aria-label={`${n.doneAt ? t.markOpen : t.markDone}: ${n.text}`} disabled={busy === n.id} onClick={() => void tick(n)}>
                <span>
                  <Icon path={TICK} size={15} strokeWidth={3} />
                </span>
              </button>
              <div className={styles.noteText}>
                <button type="button" className={styles.words} aria-label={`${t.noteChange}: ${n.text}`} onClick={() => setOpen({ note: n, ask: 'change' })}>
                  {n.text}
                </button>
                <p className={styles.under}>
                  {when ? <Badge tone={when.tone}>{when.text}</Badge> : <span>{dateText(n.doneAt ?? n.at)}</span>}
                  {about ? <Link href={about.href}>{about.text}</Link> : null}
                </p>
              </div>
            </li>
          );
        })}
      </ul>
      {open?.ask === 'change' ? (
        <NoteDialog
          note={open.note}
          about={NOTHING}
          onClose={() => setOpen(null)}
          onDelete={() => setOpen({ note: open.note, ask: 'delete' })}
          onDone={() => {
            setOpen(null);
            toast(t.noteSaved);
            again();
          }}
        />
      ) : null}
      {open?.ask === 'delete' ? (
        <AskCard
          danger
          title={t.deleteAsk}
          sub={t.noteDeleteSub}
          button={t.delete}
          yes={async () => {
            const wrong = await remove(`notes/${open.note.id}`);
            if (wrong === null) setOpen(null);
            return wrong;
          }}
          onClose={() => setOpen(null)}
        />
      ) : null}
    </>
  );
}

/** "New note", with the card it opens. */
export function AddNote({ about = NOTHING, look = 'small' }: { about?: About; look?: 'small' | 'big' }) {
  const t = usePreferences().messages.diary;
  const toast = useToast();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={look === 'big' ? styles.addBig : styles.addSmall} onClick={() => setOpen(true)}>
        {t.noteAdd}
      </button>
      {open ? (
        <NoteDialog
          about={about}
          onClose={() => setOpen(false)}
          onDone={() => {
            setOpen(false);
            toast(t.noteSaved);
            window.dispatchEvent(new Event(REFRESH_EVENT));
          }}
        />
      ) : null}
    </>
  );
}
