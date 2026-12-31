'use client';

import { cleanText, FILE_RULES, type FileKind, LIMITS, videoFits } from '@aangan/validation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../../lib/api';
import { REFRESH_EVENT } from '../../../lib/live';
import { smallPhoto, smallVideo, videoSeconds } from '../../../lib/shrink';
import { upload } from '../../../lib/upload';
import type { KeptFile } from './property-types';

/** A video up to this size goes as it is; a bigger one is made small on the phone first. */
const VIDEO_AS_IT_IS = 14 * 1024 * 1024;

/** Every kind of file that can be added: how it is checked and stored, and how many there may be. */
export type FileSet<Kind extends string> = Readonly<Record<Kind, { as: FileKind; most: number }>>;
/** The files of a property. */
export const LISTING_FILES: FileSet<FileKind> = { PHOTO: { as: 'PHOTO', most: FILE_RULES.PHOTO.most }, VIDEO: { as: 'VIDEO', most: FILE_RULES.VIDEO.most }, PDF: { as: 'PDF', most: FILE_RULES.PDF.most } };

/** A file on its way. */
export interface Job<Kind extends string = FileKind> {
  key: number;
  kind: Kind;
  file: File;
  /** The photo, seen at once. */
  picture: string | null;
  state: 'waiting' | 'making' | 'sending' | 'failed';
  /** 0 to 1. */
  done: number;
  code?: string;
}

/** The files of a property or a project that is being written: added one after the other, put in order, taken away. */
export function useFiles<Kind extends string>(/** Its address in the API. */ base: string, all: FileSet<Kind>, files: readonly KeptFile<Kind>[], show: (change: (files: KeptFile<Kind>[]) => KeptFile<Kind>[]) => void, minutes: number | null, /** So many photos, by the plan (Phase 11.1). */ photos?: number) {
  const kinds: FileSet<Kind> = photos === undefined ? all : { ...all, PHOTO: { as: 'PHOTO', most: photos } };
  const [jobs, setJobs] = useState<Job<Kind>[]>([]);
  const next = useRef(1);
  const line = useRef<Promise<void>>(Promise.resolve());
  const pictures = useRef(new Set<string>());
  const wrong = useRef(0);
  const here = useRef(true);
  const longest = useRef(minutes);
  useEffect(() => {
    longest.current = minutes;
  }, [minutes]);
  useEffect(() => {
    const all = pictures.current;
    here.current = true;
    return () => {
      // What is on its way still arrives, also when the member goes to another page of the panel.
      here.current = false;
      all.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);
  const busy = jobs.some((j) => j.state !== 'failed');
  useEffect(() => {
    if (!busy) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [busy]);

  const set = (key: number, change: Partial<Job<Kind>>) => setJobs((all) => all.map((j) => (j.key === key ? { ...j, ...change } : j)));
  const drop = (key: number) => setJobs((all) => all.filter((j) => j.key !== key));

  const run = async ({ key, kind, file }: Job<Kind>): Promise<void> => {
    const { as } = kinds[kind];
    const fail = (code?: string) => {
      wrong.current++;
      set(key, { state: 'failed', done: 0, code });
    };
    set(key, { state: 'making', done: 0, code: undefined });
    let body: Blob = file;
    if (as === 'PHOTO') body = await smallPhoto(file);
    if (as === 'VIDEO') {
      // How long it may be comes from the server a moment after the page; the server checks it again.
      if (longest.current !== null && !videoFits((await videoSeconds(file)) ?? 0, longest.current)) return fail('VIDEO_TOO_LONG');
      if (file.size > VIDEO_AS_IT_IS) body = (await smallVideo(file, FILE_RULES.VIDEO.bytes, (done) => set(key, { done }))) ?? file;
    }
    if (body.size > FILE_RULES[as].bytes) return fail(as === 'VIDEO' ? 'VIDEO_NOT_SMALL' : 'FILE_TOO_BIG');
    set(key, { state: 'sending', done: 0 });
    const name = as === 'PDF' ? `&name=${encodeURIComponent(cleanText(file.name).slice(-LIMITS.fileName))}` : '';
    const res = await upload<KeptFile<Kind>>(`${base}/files?kind=${kind}${name}`, body, (done) => set(key, { done }));
    if (!res.ok) return fail(res.error.code);
    show((all) => [...all, res.data]);
    drop(key);
    if (!here.current) window.dispatchEvent(new Event(REFRESH_EVENT));
  };
  const queue = (job: Job<Kind>) => {
    line.current = line.current.then(() => run(job));
  };

  const add = (kind: Kind, chosen: readonly File[]) => {
    const room = kinds[kind].most - files.filter((f) => f.kind === kind).length - jobs.filter((j) => j.kind === kind).length;
    const made = chosen.slice(0, Math.max(0, room)).map((file): Job<Kind> => {
      const picture = kinds[kind].as === 'PHOTO' ? URL.createObjectURL(file) : null;
      if (picture) pictures.current.add(picture);
      return { key: next.current++, kind, file, picture, state: 'waiting', done: 0 };
    });
    setJobs((all) => [...all, ...made]);
    made.forEach(queue);
    return { left: chosen.length - made.length };
  };
  const again = (job: Job<Kind>) => {
    set(job.key, { state: 'waiting', code: undefined });
    queue(job);
  };

  /** Shown at once; put back when the server says no. */
  const order = useCallback(
    async (photos: KeptFile<Kind>[]): Promise<boolean> => {
      const before = files;
      show((all) => [...photos, ...all.filter((f) => f.kind !== photos[0]?.kind)]);
      const res = await api(`${base}/files/order`, { method: 'POST', body: { ids: photos.map((p) => p.id) } });
      if (!res.ok) show(() => [...before]);
      return res.ok;
    },
    [files, base, show],
  );
  const remove = async (file: KeptFile<Kind>): Promise<string | null> => {
    const res = await api(`${base}/files/${file.id}/remove`, { method: 'POST', body: {} });
    if (!res.ok) return res.error.code ?? 'NETWORK';
    show((all) => all.filter((f) => f.id !== file.id));
    return null;
  };
  /** "Undo" of `remove`: back where it stood. */
  const restore = async (file: KeptFile<Kind>, at: number): Promise<string | null> => {
    const res = await api<KeptFile<Kind>>(`${base}/files/${file.id}/restore`, { method: 'POST', body: {} });
    if (!res.ok) return res.error.code ?? 'NETWORK';
    show((all) => (all.some((f) => f.id === file.id) ? all : [...all.slice(0, at), res.data, ...all.slice(at)]));
    return null;
  };
  /** Waits until everything went out; false = something did not. */
  const settled = async (): Promise<boolean> => {
    const before = wrong.current;
    await line.current;
    return wrong.current === before;
  };
  return { kinds, jobs, busy, minutes, add, again, drop, order, remove, restore, settled };
}
export type Files<Kind extends string> = ReturnType<typeof useFiles<Kind>>;
