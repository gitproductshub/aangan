'use client';

import { cleanText, DIARY, isContactName, LIMITS } from '@aangan/validation';
import { useState } from 'react';
import { Button } from '../../../components/Button';
import { Chip, ChipGroup } from '../../../components/Chip';
import { Icon } from '../../../components/icons';
import { ListFooter } from '../../../components/ListFooter';
import { LoadFailed } from '../../../components/LoadFailed';
import { OneLine } from '../../../components/OneLine';
import { usePreferences } from '../../../components/PreferencesProvider';
import { Photo } from '../../../components/property/Photo';
import { SkeletonList } from '../../../components/Skeleton';
import { TextField } from '../../../components/TextField';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { dateText } from '../../../lib/date';
import { sizeOfFile } from '../../../lib/money';
import { Nothing } from '../_admin/ControlTable';
import { DialogFrame } from '../_admin/DialogFrame';
import { MemberSearch } from '../_admin/ListTools';
import { FIRST, type Place, useList } from '../_admin/useList';
import guide from '../_customer/Guide.module.css';
import customers from '../_customers/Customers.module.css';
import find from '../_find/Find.module.css';
import { AskCard } from '../_property/AskCard';
import { BIN } from '../_property/DeleteDraft';
import media from '../_property/Media.module.css';
import { Choose, PICTURES } from '../_property/MediaBlocks';
import { PhotoCard } from '../_property/PhotoCard';
import styles from './Diary.module.css';
import { DiaryFrame, DiaryTabs } from './DiaryFrame';
import { type DiaryFile, diaryWrong, pictureOf } from './diary-types';
import { useRemove } from './useDiary';
import { useSend } from './useSend';

const PAPER = 'M14 3v4a1 1 0 0 0 1 1h4M17 21H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7l5 5v11a2 2 0 0 1-2 2zM9 13h6M9 17h4';
const PEN = 'M4 20h4l10.5-10.5a2.828 2.828 0 1 0-4-4L4 16v4M13.5 6.5l4 4';
type Kind = DiaryFile['kind'];

/** "Private files" (P4; Phase 5.5): photos and PDFs that nobody else can open; a tap opens one. */
export function FilesScreen() {
  const { messages } = usePreferences();
  const t = messages.diary;
  const toast = useToast();
  const remove = useRemove();
  const [kind, setKind] = useState<Kind | null>(null);
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [place, setPlace] = useState<Place>(FIRST);
  const [seen, setSeen] = useState<string | null>(null);
  const [asking, setAsking] = useState<{ file: DiaryFile; ask: 'name' | 'delete' } | null>(null);
  const list = useList<DiaryFile>(`/broker/diary/files?${new URLSearchParams({ ...(kind && { kind }), ...(q && { q }) })}`, place, setPlace);
  const { send, going, wrong } = useSend(async () => void (await list.load()));
  const nameOf = (f: DiaryFile) => f.name ?? (f.kind === 'PDF' ? 'PDF' : fill(t.photoOf, { d: dateText(f.at) }));
  const show = (next: Kind | null) => {
    setKind(next);
    setPlace(FIRST);
  };
  const add = (of: Kind, files: FileList | null) => {
    show(null);
    void send(`files?kind=${of}`, of, files, DIARY.files, async (id, file) => {
      // The name his phone gave the file, without ".pdf"; a photo is mostly called "IMG_2041": then the date says more.
      const name = [...cleanText(file.name.replace(/\.[a-z0-9]{2,5}$/i, ''))].slice(0, LIMITS.fullName).join('').trim();
      if (isContactName(name) && !/^(img|image|dsc|pxl|photo|whatsapp image)?[\d\s_()-]*$/i.test(name)) await api(`/broker/diary/files/${id}`, { method: 'POST', body: { name } });
    });
  };
  const pictures = (list.items ?? []).filter((f) => f.kind === 'PHOTO');
  const at = pictures.findIndex((f) => f.id === seen);
  const buttons = (
    <div className={styles.pair}>
      <Choose icon={PICTURES} text={t.addPhoto} accept="image/*" many onChoose={(files) => add('PHOTO', files)} />
      <Choose icon={PAPER} text={t.addPdf} accept="application/pdf" many onChoose={(files) => add('PDF', files)} />
    </div>
  );
  return (
    <DiaryFrame>
      <div className={styles.top}>
        <DiaryTabs value="files" />
        <div className={styles.topRight}>
          <MemberSearch
            text={text}
            q={q}
            label={t.fileSearch}
            placeholder={t.fileSearch}
            book
            onText={setText}
            onSearch={(next) => {
              setQ(next);
              setPlace(FIRST);
            }}
          />
        </div>
      </div>
      {going ? (
        <p className={media.goingLine} role="status">
          <b>{fill(t.sending, { a: going.at, b: going.of })}</b>
        </p>
      ) : (
        buttons
      )}
      {wrong ? <OneLine className={guide.failed}>{wrong}</OneLine> : null}
      <ChipGroup label={t.tabs.files}>
        {([null, 'PHOTO', 'PDF'] as const).map((k) => (
          <Chip key={k ?? 'all'} selected={kind === k} onClick={() => show(k)}>
            {k === null ? t.all : k === 'PHOTO' ? t.photos : t.pdfs}
          </Chip>
        ))}
      </ChipGroup>
      {!list.items ? (
        list.failed ? (
          <LoadFailed onRetry={() => void list.load()} />
        ) : (
          <SkeletonList rows={4} label={messages.common.loading} />
        )
      ) : list.items.length === 0 ? (
        <div className={`${find.card} ${find.none}`}>{kind || q ? <Nothing icon={PAPER} title={t.nothing} /> : <Nothing icon={PAPER} title={t.noFiles} sub={t.noFilesSub} />}</div>
      ) : (
        <>
          <ul className={styles.files}>
            {list.items.map((f) => (
              <li key={f.id} className={customers.card}>
                {f.kind === 'PHOTO' ? (
                  <button type="button" className={styles.file} onClick={() => setSeen(f.id)}>
                    <FileText mark={<Photo src={f.small ?? f.url} instead={<Icon path={PICTURES} size={22} strokeWidth={1.7} />} />} name={nameOf(f)} sub={`${dateText(f.at)} · ${sizeOfFile(f.bytes)}`} />
                  </button>
                ) : (
                  <a className={styles.file} href={f.url} target="_blank" rel="noreferrer">
                    <FileText mark={<Icon path={PAPER} size={22} strokeWidth={1.7} />} name={nameOf(f)} sub={`${dateText(f.at)} · ${sizeOfFile(f.bytes)}`} />
                  </a>
                )}
                <button type="button" className={styles.small} aria-label={`${t.rename}: ${nameOf(f)}`} onClick={() => setAsking({ file: f, ask: 'name' })}>
                  <Icon path={PEN} size={18} strokeWidth={1.9} />
                </button>
                <button type="button" className={`${styles.small} ${styles.red}`} aria-label={`${t.fileDelete}: ${nameOf(f)}`} onClick={() => setAsking({ file: f, ask: 'delete' })}>
                  <Icon path={BIN} size={18} strokeWidth={1.9} />
                </button>
              </li>
            ))}
          </ul>
          <ListFooter {...list.pager} />
        </>
      )}
      {at >= 0 ? <PhotoCard photos={pictures.map(pictureOf)} at={at} onAt={(n) => setSeen(pictures[n]?.id ?? null)} onClose={() => setSeen(null)} zoom={{ more: messages.site.one.zoomIn, less: messages.site.one.zoomOut }} /> : null}
      {asking?.ask === 'name' ? (
        <Rename
          file={asking.file}
          onClose={() => setAsking(null)}
          onDone={() => {
            setAsking(null);
            toast(messages.book.saved);
            void list.load();
          }}
        />
      ) : null}
      {asking?.ask === 'delete' ? (
        <AskCard
          danger
          title={t.deleteAsk}
          sub={fill(t.fileDeleteSub, { n: nameOf(asking.file) })}
          button={t.delete}
          yes={async () => {
            const failed = await remove(`files/${asking.file.id}`);
            if (failed === null) setAsking(null);
            return failed;
          }}
          onClose={() => setAsking(null)}
        />
      ) : null}
    </DiaryFrame>
  );
}

function FileText({ mark, name, sub }: { mark: React.ReactNode; name: string; sub: string }) {
  return (
    <>
      <span className={styles.fileMark}>{mark}</span>
      <span className={styles.personText}>
        <b>{name}</b>
        <span>{sub}</span>
      </span>
    </>
  );
}

function Rename({ file, onClose, onDone }: { file: DiaryFile; onClose: () => void; onDone: () => void }) {
  const t = usePreferences().messages.diary;
  const [name, setName] = useState(file.name ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    setBusy(true);
    setError(null);
    const res = await api(`/broker/diary/files/${file.id}`, { method: 'POST', body: { name } });
    if (res.ok) return onDone();
    setBusy(false);
    setError(diaryWrong(res.error.code, t.wrong));
  };
  return (
    <DialogFrame title={t.rename} busy={busy} error={error} onClose={onClose}>
      <TextField label={t.fileName} value={name} maxLength={LIMITS.fullName} autoComplete="off" onChange={(e) => setName(e.target.value)} />
      <Button fullWidth disabled={busy || !isContactName(name) || name === file.name} aria-busy={busy} onClick={() => void save()}>
        {t.save}
      </Button>
    </DialogFrame>
  );
}
