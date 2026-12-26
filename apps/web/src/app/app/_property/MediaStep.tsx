'use client';

import { FILE_RULES, type FileKind, type ListingKind } from '@aangan/validation';
import { type DragEvent, useRef, useState } from 'react';
import { Icon, ICON } from '../../../components/icons';
import { OneLine } from '../../../components/OneLine';
import { usePreferences } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import { sizeOfFile } from '../../../lib/money';
import guide from '../_customer/Guide.module.css';
import { Ask } from './Ask';
import { AskCard } from './AskCard';
import { BIN } from './DeleteDraft';
import styles from './Media.module.css';
import { fileText } from './property-errors';
import { type ListingFile, wordsFor } from './property-types';
import { PhotoCard } from './PhotoCard';
import property from './Property.module.css';
import type { Files, Job } from './useFiles';
import { useFileRemoved } from './useUndo';

const CAMERA = 'M5 7h1a2 2 0 0 0 2-2a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1a2 2 0 0 0 2 2h1a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2M9 13a3 3 0 1 0 6 0a3 3 0 0 0-6 0';
export const PICTURES = 'M15 8h.01M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM4 16l4.5-4.5a2 2 0 0 1 2.8 0L16 16M14 14l1.2-1.2a2 2 0 0 1 2.8 0L20 15';
const FILM = 'M15 10l4.6-2.3A1 1 0 0 1 21 8.6v6.8a1 1 0 0 1-1.4.9L15 14zM3 8a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z';
const PAPER = 'M14 3v4a1 1 0 0 0 1 1h4M17 21H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7l5 5v11a2 2 0 0 1-2 2zM9 13h6M9 17h4';
const LOCK = 'M6 11h12v9H6zM8 11V7a4 4 0 0 1 8 0v4';
const ACCEPT: Record<FileKind, string> = { PHOTO: 'image/*', VIDEO: 'video/mp4,video/quicktime,video/*', PDF: 'application/pdf' };

/** "Photos and video" of "Add property": photos with their order and cover, one video, papers. All of it can wait. */
export function MediaStep({ listing, list, files, minutes }: { listing: ListingKind; list: readonly ListingFile[]; files: Files; /** How long the video may be; not known yet = not said. */ minutes: number | null }) {
  const { messages } = usePreferences();
  const t = wordsFor(messages.property, listing).files;
  const [open, setOpen] = useState<string | null>(null);
  const [asking, setAsking] = useState<ListingFile | null>(null);
  const removed = useFileRemoved(files.restore);
  const [note, setNote] = useState<string | null>(null);
  const [drag, setDrag] = useState<string | null>(null);
  const of = (kind: FileKind) => list.filter((f) => f.kind === kind);
  const jobs = (kind: FileKind) => files.jobs.filter((j) => j.kind === kind);
  const photos = of('PHOTO');
  const at = photos.findIndex((p) => p.id === open);
  const room = (kind: FileKind) => FILE_RULES[kind].most - of(kind).length - jobs(kind).length;

  const take = (kind: FileKind, chosen: FileList | null) => {
    if (!chosen?.length) return;
    const { left } = files.add(kind, [...chosen]);
    setNote(left > 0 ? fill(t.full, { n: FILE_RULES[kind].most }) : null);
  };
  const move = (from: number, to: number) => {
    const next = [...photos];
    const [one] = next.splice(from, 1);
    if (!one || to < 0 || to > next.length || from === to) return;
    next.splice(to, 0, one);
    void files.order(next).then((ok) => setNote(ok ? null : t.wrong.other));
  };
  const drop = (e: DragEvent, to?: number) => {
    e.preventDefault();
    e.stopPropagation();
    const from = photos.findIndex((p) => p.id === drag);
    setDrag(null);
    if (from < 0) take('PHOTO', e.dataTransfer.files);
    else if (to !== undefined) move(from, to);
  };
  const act = (icon: string, text: string, onClick: () => void, { off = false, red = false } = {}) => (
    <button type="button" className={`${property.act} ${red ? property.red : ''}`} disabled={off} onClick={onClick}>
      <Icon path={icon} size={18} strokeWidth={1.9} />
      {text}
    </button>
  );
  const count = (kind: FileKind) => <span className={styles.count}>{`${of(kind).length} / ${FILE_RULES[kind].most}`}</span>;
  const mb = (kind: FileKind) => ({ n: FILE_RULES[kind].most, mb: FILE_RULES[kind].bytes / 1024 / 1024 });

  return (
    <div className={property.stack} onDragOver={(e) => e.preventDefault()} onDrop={(e) => drop(e)}>
      <Ask region title={t.photos} side={count('PHOTO')}>
        <p className={property.hint}>{fill(t.photosHelp, mb('PHOTO'))}</p>
        {room('PHOTO') > 0 ? (
          <div className={styles.adds}>
            <Choose className={styles.onPhone} icon={CAMERA} text={t.take} accept={ACCEPT.PHOTO} camera onChoose={(f) => take('PHOTO', f)} />
            <Choose icon={PICTURES} text={t.choose} accept={ACCEPT.PHOTO} many onChoose={(f) => take('PHOTO', f)} />
            <span className={styles.drop}>{t.drop}</span>
          </div>
        ) : null}
        {photos.length + jobs('PHOTO').length > 0 ? (
          <>
            <ul className={styles.grid}>
              {photos.map((p, i) => (
                <li key={p.id} className={drag === p.id ? styles.held : undefined} draggable onDragStart={() => setDrag(p.id)} onDragEnd={() => setDrag(null)} onDragOver={(e) => e.preventDefault()} onDrop={(e) => drop(e, i)}>
                  <button type="button" className={styles.tile} aria-label={fill(t.photoOf, { n: i + 1 })} onClick={() => setOpen(p.id)}>
                    <img src={p.small ?? p.url} alt="" loading="lazy" draggable={false} />
                    {i === 0 ? <span className={styles.cover}>{t.cover}</span> : null}
                  </button>
                </li>
              ))}
              {jobs('PHOTO').map((job) => (
                <li key={job.key} className={styles.tile} data-state={job.state}>
                  {job.picture ? <img src={job.picture} alt="" /> : null}
                  <Going job={job} files={files} small />
                </li>
              ))}
            </ul>
            <p className={property.hint}>{t.hint}</p>
          </>
        ) : null}
      </Ask>

      <Ask region title={t.video}>
        {minutes === null ? null : <p className={property.hint}>{`${fill(t.videoHelp, { ...mb('VIDEO'), m: minutes })} ${t.videoLong}`}</p>}
        {of('VIDEO').map((v) => (
          <div key={v.id} className={styles.film}>
            <video src={v.url} controls playsInline preload="metadata" aria-label={t.video} />
            <button type="button" className={styles.away} onClick={() => setAsking(v)}>
              <Icon path={BIN} size={17} strokeWidth={1.9} />
              {t.remove}
            </button>
          </div>
        ))}
        {jobs('VIDEO').map((job) => (
          <Going key={job.key} job={job} files={files} />
        ))}
        {room('VIDEO') > 0 ? <Choose icon={FILM} text={t.addVideo} accept={ACCEPT.VIDEO} onChoose={(f) => take('VIDEO', f)} /> : null}
      </Ask>

      <Ask region title={t.papers} side={count('PDF')}>
        <p className={property.hint}>{t.papersFor}</p>
        <p className={property.hint}>{fill(t.papersMax, mb('PDF'))}</p>
        <p className={styles.lock}>
          <Icon path={LOCK} size={15} />
          {t.papersHelp}
        </p>
        <Papers list={of('PDF')} onRemove={setAsking} />
        {jobs('PDF').map((job) => (
          <Going key={job.key} job={job} files={files} />
        ))}
        {room('PDF') > 0 ? <Choose icon={PAPER} text={t.addPdf} accept={ACCEPT.PDF} many onChoose={(f) => take('PDF', f)} /> : null}
      </Ask>
      {note ? <OneLine className={guide.failed}>{note}</OneLine> : null}

      {at >= 0 && !asking ? (
        <PhotoCard photos={photos} at={at} onAt={(n) => setOpen(photos[n]?.id ?? null)} onClose={() => setOpen(null)}>
          <div className={styles.does}>
            {act(ICON.chevronLeft, t.left, () => move(at, at - 1), { off: at === 0 })}
            {act(ICON.chevronRight, t.right, () => move(at, at + 1), { off: at === photos.length - 1 })}
            {act(PICTURES, at === 0 ? t.isCover : t.makeCover, () => move(at, 0), { off: at === 0 })}
            {act(BIN, t.remove, () => setAsking(photos[at] ?? null), { red: true })}
          </div>
        </PhotoCard>
      ) : null}
      {asking ? (
        <AskCard
          danger
          {...t.removeAsk}
          button={t.remove}
          yes={async () => {
            const wrong = await files.remove(asking);
            if (wrong) return fileText(wrong, messages);
            removed(asking, list.indexOf(asking));
            setAsking(null);
            setOpen(null);
            return null;
          }}
          onClose={() => setAsking(null)}
        />
      ) : null}
    </div>
  );
}

/** A big button that opens the camera or the files of the phone. */
export function Choose({ icon, text, accept, camera = false, many = false, className = '', onChoose }: { icon: string; text: string; accept: string; camera?: boolean; many?: boolean; className?: string; onChoose: (files: FileList | null) => void }) {
  const box = useRef<HTMLInputElement>(null);
  return (
    <button type="button" className={`${styles.choose} ${className}`} onClick={() => box.current?.click()}>
      <Icon path={icon} size={22} strokeWidth={1.7} />
      {text}
      <input
        ref={box}
        type="file"
        hidden
        tabIndex={-1}
        aria-hidden="true"
        accept={accept}
        multiple={many}
        {...(camera ? { capture: 'environment' as const } : {})}
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => {
          onChoose(e.target.files);
          // The same file may be chosen again.
          e.target.value = '';
        }}
      />
    </button>
  );
}

/** How far a file is; when it did not work: why, and what now. */
function Going({ job, files, small = false }: { job: Job; files: Files; small?: boolean }) {
  const { messages } = usePreferences();
  const t = messages.property.files;
  const p = Math.round(job.done * 100);
  if (job.state === 'failed') {
    return (
      <div className={small ? styles.failedTile : styles.failedLine} role="alert">
        <span>{fileText(job.code, messages, files.minutes)}</span>
        <span className={styles.two}>
          <button type="button" onClick={() => files.again(job)}>
            {t.again}
          </button>
          <button type="button" onClick={() => files.drop(job.key)}>
            {t.forget}
          </button>
        </span>
      </div>
    );
  }
  const text = job.state === 'waiting' ? t.waiting : job.state === 'sending' && p === 100 ? t.storing : fill(job.state === 'making' ? t.making : t.sending, { p });
  const bar = (
    <span className={styles.bar} role="progressbar" aria-label={text} aria-valuemin={0} aria-valuemax={100} aria-valuenow={p}>
      <span style={{ width: `${Math.max(4, p)}%` }} />
    </span>
  );
  if (small) return <span className={styles.going}>{bar}</span>;
  return (
    <div className={styles.goingLine}>
      <b>{text}</b>
      {bar}
      {job.kind === 'VIDEO' ? <span>{t.keepOpen}</span> : null}
    </div>
  );
}

/** PDFs as lines: a tap opens one. */
export function Papers({ list, onRemove }: { list: readonly ListingFile[]; onRemove?: (file: ListingFile) => void }) {
  const t = usePreferences().messages.property.files;
  if (list.length === 0) return null;
  return (
    <ul className={styles.papers}>
      {list.map((f) => (
        <li key={f.id}>
          <a href={f.url} target="_blank" rel="noreferrer" aria-label={`${t.open}: ${f.name ?? 'PDF'}`}>
            <span className={styles.paperMark}>
              <Icon path={PAPER} size={20} strokeWidth={1.8} />
            </span>
            <span className={styles.paperName}>
              <b>{f.name ?? 'PDF'}</b>
              <span>{sizeOfFile(f.bytes)}</span>
            </span>
          </a>
          {onRemove ? (
            <button type="button" className={styles.bin} aria-label={`${t.remove}: ${f.name ?? 'PDF'}`} onClick={() => onRemove(f)}>
              <Icon path={BIN} size={18} strokeWidth={1.9} />
            </button>
          ) : (
            <Icon path={ICON.chevronRight} size={18} strokeWidth={2.2} />
          )}
        </li>
      ))}
    </ul>
  );
}
