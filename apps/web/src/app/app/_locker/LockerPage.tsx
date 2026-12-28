'use client';

import { FILE_RULES, LOCKER, LOCKER_PAPERS, type LockerPaper } from '@aangan/validation';
import { useCallback, useState } from 'react';
import { EmptyState } from '../../../components/EmptyState';
import { Icon } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { OneLine } from '../../../components/OneLine';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { PICTURES } from '../../../lib/page-icons';
import { smallPhoto } from '../../../lib/shrink';
import { upload } from '../../../lib/upload';
import { useRefresh } from '../_admin/useRefresh';
import guide from '../_customer/Guide.module.css';
import land from '../_developer/Land.module.css';
import { LOCK } from '../_diary/DiaryFrame';
import { AskCard } from '../_property/AskCard';
import { BIN } from '../_property/DeleteDraft';
import media from '../_property/Media.module.css';
import { Choose } from '../_property/MediaBlocks';
import { fileText } from '../_property/property-errors';
import { useMember } from '../member-context';
import { DoorsCard } from './DoorsCard';
import styles from './Locker.module.css';
import { lockerWrong, type PaperFile } from './locker-types';
import { PAPER, PaperFiles } from './PaperFiles';
import { usePaper } from './usePaper';

/** Document locker of one project (P3; Phase 7.6): the three papers, who wants to see them, and who looked. Super Admin sees the papers and who looked. */
export function LockerPage({ id }: { id: string }) {
  const { messages } = usePreferences();
  const { locker: t, project: words } = messages;
  const toast = useToast();
  const looks = useMember().role === 'SUPER_ADMIN';
  const base = looks ? `/admin/locker/projects/${id}` : `/developer/projects/${id}/locker`;
  const [files, setFiles] = useState<PaperFile[] | null>(null);
  const [failed, setFailed] = useState<'gone' | 'load' | null>(null);
  const [going, setGoing] = useState<{ paper: LockerPaper; at: number; of: number } | null>(null);
  const [wrong, setWrong] = useState<string | null>(null);
  const [asking, setAsking] = useState<PaperFile | null>(null);
  const paper = usePaper();
  const load = useCallback(async () => {
    const res = await api<PaperFile[]>(looks ? `${base}/files` : base);
    setFailed(res.ok ? null : res.status === 404 || res.status === 400 ? 'gone' : 'load');
    if (res.ok) setFiles(res.data);
  }, [base, looks]);
  useRefresh(load);
  if (failed === 'gone') return <EmptyState title={messages.project.gone} />;
  if (!files) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={4} label={messages.common.loading} />;

  const add = async (of: LockerPaper, kind: PaperFile['kind'], chosen: FileList | null) => {
    const room = LOCKER.most - files.filter((f) => f.paper === of).length;
    const list = [...(chosen ?? [])].slice(0, room);
    setWrong((chosen?.length ?? 0) > room ? fileText('FILES_FULL', messages) : null);
    for (const [i, file] of list.entries()) {
      setGoing({ paper: of, at: i + 1, of: list.length });
      const body = kind === 'PHOTO' ? await smallPhoto(file) : file;
      const res = body.size > FILE_RULES[kind].bytes ? { ok: false as const, error: { code: 'FILE_TOO_BIG' } } : await upload<{ id: string }>(`${base}?paper=${of}&kind=${kind}`, body, () => undefined);
      if (!res.ok) {
        const { code } = res.error;
        setWrong(code === 'PROJECT_GONE' ? lockerWrong(code, messages) : fileText(code, messages));
        break;
      }
      if (i === list.length - 1) toast(t.added);
      await load();
    }
    setGoing(null);
  };
  const remove = async (file: PaperFile): Promise<string | null> => {
    const res = await api(`/developer/locker/files/${file.id}/remove`, { method: 'POST', body: {} });
    // Already deleted on another device: that is what was asked.
    if (!res.ok && res.error.code !== 'LOCKER_GONE') return lockerWrong(res.error.code, messages);
    const back = async () => {
      const again = await api(`/developer/locker/files/${file.id}/restore`, { method: 'POST', body: {} });
      toast(again.ok ? messages.common.undone : lockerWrong(again.error.code, messages));
      await load();
    };
    setAsking(null);
    toast(t.removed, res.ok ? () => void back() : undefined);
    await load();
    return null;
  };
  return (
    <div className={styles.page}>
      <section className={land.safe} aria-label={t.safe}>
        <span aria-hidden="true">
          <Icon path={LOCK} size={20} strokeWidth={1.9} />
        </span>
        <p>
          <b>{t.safe}</b>
          {t.safeSub}
        </p>
      </section>
      {wrong ? <OneLine className={guide.failed}>{wrong}</OneLine> : null}
      <ul className={styles.three} aria-label={t.title}>
        {LOCKER_PAPERS.map((of) => {
          const own = files.filter((f) => f.paper === of);
          const name = words.papers.names[of];
          return (
            <li key={of} className={styles.card}>
              <div className={styles.head}>
                <span className={styles.mark} aria-hidden="true">
                  <Icon path={PAPER} size={22} strokeWidth={1.7} />
                </span>
                <div>
                  <h2>{name}</h2>
                  <p>{t.what[of]}</p>
                </div>
              </div>
              {own.length ? (
                <PaperFiles
                  files={own}
                  onOpen={paper.open}
                  extra={
                    looks
                      ? undefined
                      : (f) => (
                          <button type="button" className={styles.bin} aria-label={`${t.remove}: ${name}`} onClick={() => setAsking(f)}>
                            <Icon path={BIN} size={18} strokeWidth={1.9} />
                          </button>
                        )
                  }
                />
              ) : (
                <p className={styles.none}>{t.noFile}</p>
              )}
              {looks || own.length >= LOCKER.most ? null : going?.paper === of ? (
                <p className={media.goingLine} role="status">
                  <b>{fill(messages.diary.sending, { a: going.at, b: going.of })}</b>
                </p>
              ) : (
                <div className={styles.pair} role="group" aria-label={name}>
                  <Choose icon={PICTURES} text={t.photo} accept="image/*" many onChoose={(chosen) => void add(of, 'PHOTO', chosen)} />
                  <Choose icon={PAPER} text={t.pdf} accept="application/pdf" many onChoose={(chosen) => void add(of, 'PDF', chosen)} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <DoorsCard id={id} looks={looks} />
      {paper.card}
      {asking ? <AskCard danger title={t.removeAsk[0] ?? ''} sub={t.removeAsk[1] ?? ''} button={t.remove} yes={() => remove(asking)} onClose={() => setAsking(null)} /> : null}
    </div>
  );
}
