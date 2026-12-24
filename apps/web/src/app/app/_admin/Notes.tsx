'use client';

import { isNote, LIMITS } from '@aangan/validation';
import { type Dispatch, type FormEvent, type RefObject, type SetStateAction, useCallback, useEffect, useRef, useState } from 'react';
import { FieldBox } from '../../../components/FieldBox';
import { Icon } from '../../../components/icons';
import { OneLine, OneLineText } from '../../../components/OneLine';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { api } from '../../../lib/api';
import { fill } from '../../../i18n/config';
import { TICK } from './ControlTable';
import { whenText } from './member-types';
import styles from './Notes.module.css';
import { PopCard } from './PopCard';
import { useRefresh } from './useRefresh';

interface Note {
  id: string;
  text: string;
  at: string;
}
const NOTE = 'M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v8l-6 6H6a2 2 0 0 1-2-2zM14 20v-4a2 2 0 0 1 2-2h4M8 9h8M8 13h4';
const PLUS = 'M12 5v14M5 12h14';
/** How long a ticked note stays, crossed out, with "Undo". */
const UNDO_MS = 5000;

/** "My notes" (photos 4 and 7): the button with the number of open notes, and its card. Only the person who writes them sees them. */
export function Notes({ wide }: { wide: boolean }) {
  const { messages } = usePreferences();
  const t = messages.dash;
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [failed, setFailed] = useState(false);
  /** Ticked a moment ago: still in the list, crossed out. */
  const [ticked, setTicked] = useState<Note[]>([]);
  const load = useCallback(async () => {
    const res = await api<Note[]>('/admin/notes');
    setFailed(!res.ok);
    if (res.ok) setNotes(res.data);
  }, []);
  useRefresh(load);
  const gone = new Set(ticked.map((n) => n.id));
  const waiting = (notes ?? []).filter((n) => !gone.has(n.id));
  const list = [...waiting, ...ticked].sort((a, b) => b.at.localeCompare(a.at));
  return (
    <>
      <button ref={button} type="button" className={styles.button} aria-label={waiting.length > 0 ? `${t.notes}: ${waiting.length}` : t.notes} aria-expanded={open} onClick={() => setOpen(true)}>
        <Icon path={NOTE} size={wide ? 19 : 22} />
        {waiting.length > 0 ? <span className={styles.badge}>{waiting.length}</span> : null}
      </button>
      {open ? <NotesCard anchor={button} wide={wide} count={waiting.length} list={notes ? list : null} gone={gone} failed={failed} load={load} setTicked={setTicked} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function NotesCard({ anchor, wide, count, list, gone, failed, load, setTicked, onClose }: { anchor: RefObject<HTMLButtonElement | null>; wide: boolean; count: number; list: Note[] | null; gone: Set<string>; failed: boolean; load: () => Promise<void>; setTicked: Dispatch<SetStateAction<Note[]>>; onClose: () => void }) {
  const { messages } = usePreferences();
  const t = messages.dash;
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The card is closed: what was ticked is done for good.
  useEffect(() => () => setTicked([]), [setTicked]);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !isNote(text)) return;
    setBusy(true);
    setError(null);
    const res = await api('/admin/notes', { method: 'POST', body: { text } });
    if (res.ok) {
      setText('');
      await load();
    } else setError(res.error.code === 'NOTES_FULL' ? t.notesFull : messages.settings.saveFail);
    setBusy(false);
  };
  const drop = (note: Note) => setTicked((all) => all.filter((n) => n.id !== note.id));
  const mark = async (note: Note, done: boolean) => {
    setError(null);
    if (done) {
      setTicked((all) => [...all, note]);
      setTimeout(() => drop(note), UNDO_MS);
    }
    const res = await api(`/admin/notes/${note.id}/${done ? 'done' : 'back'}`, { method: 'POST' });
    if (!res.ok) setError(messages.settings.saveFail);
    await load();
    // Undone, or not saved: open again as before.
    if (!res.ok || !done) drop(note);
  };
  return (
    <PopCard title={t.notes} count={count} wide={wide} anchor={anchor} begun={text.trim() !== ''} onClose={onClose}>
      <form onSubmit={(e) => void save(e)}>
        <FieldBox className={styles.field}>
          <input value={text} maxLength={LIMITS.note} aria-label={t.notePh} placeholder={t.notePh} enterKeyHint="done" autoComplete="off" onChange={(e) => setText(e.target.value)} />
          <button type="submit" className={styles.save} disabled={busy || !isNote(text)}>
            <Icon path={PLUS} size={16} strokeWidth={2.4} />
            {messages.policyEdit.save}
          </button>
        </FieldBox>
      </form>
      {error ? <OneLine className={styles.error}>{error}</OneLine> : null}
      {!list ? (
        failed ? <OneLine className={styles.error}>{messages.admin.loadFail}</OneLine> : <SkeletonList rows={3} label={messages.common.loading} />
      ) : list.length === 0 ? (
        <p className={styles.none}>{t.noNotes}</p>
      ) : (
        <ul className={styles.list}>
          {list.map((n) => {
            const done = gone.has(n.id);
            return (
              <li key={n.id} className={done ? `${styles.note} ${styles.done}` : styles.note}>
                <button type="button" role="checkbox" aria-checked={done} aria-label={fill(t.noteDone, { note: n.text })} className={styles.circle} onClick={() => void mark(n, !done)}>
                  <span>{done ? <Icon path={TICK} size={14} strokeWidth={3} /> : null}</span>
                </button>
                <span className={styles.text}>
                  <span className={styles.words}>{n.text}</span>
                  <span className={styles.when}>{whenText(messages.admin, n.at)}</span>
                </span>
                {done ? (
                  <button type="button" className={styles.undo} onClick={() => void mark(n, false)}>
                    {t.undo}
                  </button>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      <p className={styles.foot}>
        <Icon path={TICK} size={16} strokeWidth={2.4} />
        <OneLineText>{wide ? t.noteHint : t.noteHintShort}</OneLineText>
      </p>
    </PopCard>
  );
}
