'use client';

import { useCallback, useState } from 'react';
import { ListFooter } from '../../../components/ListFooter';
import { LoadFailed } from '../../../components/LoadFailed';
import { OptionGroup } from '../../../components/OptionGroup';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { api } from '../../../lib/api';
import { Nothing } from '../_admin/ControlTable';
import { FIRST, type Place, useList } from '../_admin/useList';
import { useRefresh } from '../_admin/useRefresh';
import property from '../_property/Property.module.css';
import styles from './Diary.module.css';
import { DiaryFrame, DiaryTabs } from './DiaryFrame';
import type { DiaryNote } from './diary-types';
import { AddNote, NoteLines } from './NoteLines';

const PEN = 'M4 20h4L18.5 9.5a2.8 2.8 0 0 0-4-4L4 16v4M13.5 6.5l4 4';

/** "Private notes and reminders" (P4; Phase 5.5): what has a time leads, the late ones first; beside it (on a phone under it) what he only wants to keep. */
export function NotesScreen() {
  const { messages } = usePreferences();
  const t = messages.diary;
  const [due, setDue] = useState<DiaryNote[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    const res = await api<DiaryNote[]>('/broker/diary/reminders');
    setFailed(!res.ok);
    if (res.ok) setDue(res.data);
  }, []);
  useRefresh(load);
  const [show, setShow] = useState<'NOTES' | 'DONE'>('NOTES');
  const [place, setPlace] = useState<Place>(FIRST);
  const list = useList<DiaryNote>(`/broker/diary/notes?show=${show}`, place, setPlace);
  const loading = <SkeletonList rows={3} label={messages.common.loading} />;
  return (
    <DiaryFrame>
      <div className={styles.top}>
        <DiaryTabs value="notes" />
        <div className={styles.newNote}>
          <AddNote look="big" />
        </div>
      </div>
      <div className={styles.two}>
        <section className={`${property.card} ${property.part}`} aria-label={t.reminders}>
          <h3 className={property.partTitle}>{t.reminders}</h3>
          {!due ? failed ? <LoadFailed onRetry={() => void load()} /> : loading : due.length === 0 ? <p className={property.nowText}>{t.noReminders}</p> : <NoteLines notes={due} />}
        </section>
        <section className={`${property.card} ${property.part}`} aria-label={t.notes}>
          <div className={styles.head}>
            <h3 className={property.partTitle}>{t.notes}</h3>
            <OptionGroup
              look="compact"
              label={t.notes}
              options={[
                { value: 'NOTES', label: t.notesOpen },
                { value: 'DONE', label: t.notesDone },
              ]}
              value={show}
              onChange={(next: 'NOTES' | 'DONE') => {
                setShow(next);
                setPlace(FIRST);
              }}
            />
          </div>
          {!list.items ? (
            list.failed ? (
              <LoadFailed onRetry={() => void list.load()} />
            ) : (
              loading
            )
          ) : list.items.length === 0 ? (
            show === 'DONE' ? (
              <p className={property.nowText}>{t.noDone}</p>
            ) : (
              <Nothing icon={PEN} title={t.noNotes} sub={t.noNotesSub} />
            )
          ) : (
            <>
              <NoteLines notes={list.items} />
              <ListFooter {...list.pager} />
            </>
          )}
        </section>
      </div>
    </DiaryFrame>
  );
}
