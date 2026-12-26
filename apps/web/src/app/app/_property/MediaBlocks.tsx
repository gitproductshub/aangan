'use client';

import type { FileKind } from '@aangan/validation';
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
import type { KeptFile } from './property-types';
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

/** One card of the step: pictures, the video or PDFs. */
interface MediaBlock<Kind extends string> {
  kind: Kind;
  title: string;
  hints: string[];
  /** Said with a lock: who sees them. */
  lock?: string;
  /** The words of its button; pictures have their own. */
  add?: string;
}

/** The files of a property or a project, kind by kind: pictures with their order (the first photo is the cover), one video, PDFs. All of it can wait. */
export function MediaBlocks<Kind extends string>({ blocks, list, files, from }: { blocks: MediaBlock<Kind>[]; /** "It goes away from this property." */ from?: string; list: readonly KeptFile<Kind>[]; files: Files<Kind> }) {
  const { messages } = usePreferences();
  const t = messages.property.files;
  const [open, setOpen] = useState<string | null>(null);
  const [asking, setAsking] = useState<KeptFile<Kind> | null>(null);
  const removed = useFileRemoved(files.restore);
  const [note, setNote] = useState<string | null>(null);
  const [drag, setDrag] = useState<string | null>(null);
  const { kinds } = files;
  const of = (kind: Kind) => list.filter((f) => f.kind === kind);
  const jobs = (kind: Kind) => files.jobs.filter((j) => j.kind === kind);
  const room = (kind: Kind) => kinds[kind].most - of(kind).length - jobs(kind).length;
  /** The pictures the open one, or the one that is held, belongs to. */
  const besides = (id: string | null) => {
    const one = list.find((f) => f.id === id);
    return one ? of(one.kind) : [];
  };
  const shown = besides(open);
  const at = shown.findIndex((p) => p.id === open);

  const take = (kind: Kind, chosen: FileList | null) => {
    if (!chosen?.length) return;
    const { left } = files.add(kind, [...chosen]);
    setNote(left > 0 ? fill(t.full, { n: kinds[kind].most }) : null);
  };
  const move = (all: KeptFile<Kind>[], from: number, to: number) => {
    const next = [...all];
    const [one] = next.splice(from, 1);
    if (!one || to < 0 || to > next.length || from === to) return;
    next.splice(to, 0, one);
    void files.order(next).then((ok) => setNote(ok ? null : t.wrong.other));
  };
  const drop = (e: DragEvent, kind: Kind, to?: number) => {
    e.preventDefault();
    e.stopPropagation();
    const held = besides(drag);
    const from = held.findIndex((p) => p.id === drag);
    setDrag(null);
    if (from < 0) take(kind, e.dataTransfer.files);
    else if (to !== undefined && held[0]?.kind === kind) move(held, from, to);
  };
  const act = (icon: string, text: string, onClick: () => void, { off = false, red = false } = {}) => (
    <button type="button" className={`${property.act} ${red ? property.red : ''}`} disabled={off} onClick={onClick}>
      <Icon path={icon} size={18} strokeWidth={1.9} />
      {text}
    </button>
  );
  const pictures = blocks.filter((b) => kinds[b.kind].as === 'PHOTO');

  const inside = ({ kind, hints, lock, add = '' }: MediaBlock<Kind>) => {
    const { as } = kinds[kind];
    const hint = hints.map((h) => (
      <p key={h} className={property.hint}>
        {h}
      </p>
    ));
    const going = jobs(kind).map((job) => <Going key={job.key} job={job} files={files} film={as === 'VIDEO'} />);
    if (as === 'VIDEO') {
      return (
        <>
          {hint}
          {of(kind).map((v) => (
            <div key={v.id} className={styles.film}>
              <video src={v.url} controls playsInline preload="metadata" aria-label={t.video} />
              <button type="button" className={styles.away} onClick={() => setAsking(v)}>
                <Icon path={BIN} size={17} strokeWidth={1.9} />
                {t.remove}
              </button>
            </div>
          ))}
          {going}
          {room(kind) > 0 ? <Choose icon={FILM} text={add} accept={ACCEPT.VIDEO} onChoose={(f) => take(kind, f)} /> : null}
        </>
      );
    }
    if (as === 'PDF') {
      return (
        <>
          {hint}
          {lock ? (
            <p className={styles.lock}>
              <Icon path={LOCK} size={15} />
              {lock}
            </p>
          ) : null}
          <Papers list={of(kind)} onRemove={(f) => setAsking(list.find((x) => x.id === f.id) ?? null)} />
          {going}
          {room(kind) > 0 ? <Choose icon={PAPER} text={add} accept={ACCEPT.PDF} many onChoose={(f) => take(kind, f)} /> : null}
        </>
      );
    }
    const photos = of(kind);
    return (
      <>
        {hint}
        {room(kind) > 0 ? (
          <div className={styles.adds}>
            <Choose className={styles.onPhone} icon={CAMERA} text={t.take} accept={ACCEPT.PHOTO} camera onChoose={(f) => take(kind, f)} />
            <Choose icon={PICTURES} text={t.choose} accept={ACCEPT.PHOTO} many onChoose={(f) => take(kind, f)} />
            <span className={styles.drop}>{t.drop}</span>
          </div>
        ) : null}
        {photos.length + jobs(kind).length > 0 ? (
          <>
            <ul className={styles.grid}>
              {photos.map((p, i) => (
                <li key={p.id} className={drag === p.id ? styles.held : undefined} draggable onDragStart={() => setDrag(p.id)} onDragEnd={() => setDrag(null)} onDragOver={(e) => e.preventDefault()} onDrop={(e) => drop(e, kind, i)}>
                  <button type="button" className={styles.tile} aria-label={fill(t.photoOf, { n: i + 1 })} onClick={() => setOpen(p.id)}>
                    <img src={p.small ?? p.url} alt="" loading="lazy" draggable={false} />
                    {i === 0 && kind === 'PHOTO' ? <span className={styles.cover}>{t.cover}</span> : null}
                  </button>
                </li>
              ))}
              {jobs(kind).map((job) => (
                <li key={job.key} className={styles.tile} data-state={job.state}>
                  {job.picture ? <img src={job.picture} alt="" /> : null}
                  <Going job={job} files={files} small />
                </li>
              ))}
            </ul>
            {kind === 'PHOTO' ? <p className={property.hint}>{t.hint}</p> : null}
          </>
        ) : null}
      </>
    );
  };

  return (
    <div className={property.stack}>
      {blocks.map((b) => {
        const box = (
          <Ask region title={b.title} side={kinds[b.kind].as === 'VIDEO' ? undefined : <span className={styles.count}>{`${of(b.kind).length} / ${kinds[b.kind].most}`}</span>}>
            {inside(b)}
          </Ask>
        );
        // Dropped on a card of pictures: into that one; anywhere else: the photos.
        const kind = pictures.includes(b) ? b.kind : pictures[0]?.kind;
        return kind ? (
          <div key={b.kind} onDragOver={(e) => e.preventDefault()} onDrop={(e) => drop(e, kind)}>
            {box}
          </div>
        ) : (
          <div key={b.kind}>{box}</div>
        );
      })}
      {note ? <OneLine className={guide.failed}>{note}</OneLine> : null}

      {at >= 0 && !asking ? (
        <PhotoCard photos={shown} at={at} onAt={(n) => setOpen(shown[n]?.id ?? null)} onClose={() => setOpen(null)}>
          <div className={styles.does}>
            {act(ICON.chevronLeft, t.left, () => move(shown, at, at - 1), { off: at === 0 })}
            {act(ICON.chevronRight, t.right, () => move(shown, at, at + 1), { off: at === shown.length - 1 })}
            {shown[at]?.kind === 'PHOTO' ? act(PICTURES, at === 0 ? t.isCover : t.makeCover, () => move(shown, at, 0), { off: at === 0 }) : null}
            {act(BIN, t.remove, () => setAsking(shown[at] ?? null), { red: true })}
          </div>
        </PhotoCard>
      ) : null}
      {asking ? (
        <AskCard
          danger
          title={t.removeAsk.title}
          sub={from ?? t.removeAsk.sub}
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
function Going<Kind extends string>({ job, files, small = false, film = false }: { job: Job<Kind>; files: Files<Kind>; small?: boolean; film?: boolean }) {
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
      {film ? <span>{t.keepOpen}</span> : null}
    </div>
  );
}

/** PDFs as lines: a tap opens one. */
export function Papers({ list, onRemove }: { list: readonly Pick<KeptFile<string>, 'id' | 'url' | 'name' | 'bytes'>[]; onRemove?: (file: { id: string }) => void }) {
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
