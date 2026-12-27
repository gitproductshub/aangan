'use client';

import { LOCKER_PAPERS } from '@aangan/validation';
import Link from 'next/link';
import { useCallback, useState } from 'react';
import { Button } from '../../../components/Button';
import { Badge } from '../../../components/Chip';
import { EmptyState } from '../../../components/EmptyState';
import { Icon } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { OneLine } from '../../../components/OneLine';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { useToast } from '../../../components/Toast';
import { api } from '../../../lib/api';
import { dateText } from '../../../lib/date';
import { useRefresh } from '../_admin/useRefresh';
import guide from '../_customer/Guide.module.css';
import { LOCK } from '../_diary/DiaryFrame';
import find from '../_find/Find.module.css';
import { AskCard } from '../_property/AskCard';
import styles from './Locker.module.css';
import { DOOR_TONE, type DoorState, type LockerAnswer, lockerWrong } from './locker-types';
import { PAPER, PaperFiles } from './PaperFiles';
import { usePaper } from './usePaper';

/** So many of the four steps are done. */
const DONE: Record<DoorState, number> = { ASKED: 1, AGREED: 2, OPEN: 4, OVER: 0, REFUSED: 0, CLOSED: 0 };

/** The papers of a project for whoever is interested (P3 "only admin-verified"; Phase 7.6): how it works, the own request, and the papers while they are open. */
export function AskPapers({ id }: { id: string }) {
  const { messages } = usePreferences();
  const { locker, project: words } = messages;
  const t = locker.ask;
  const toast = useToast();
  const paper = usePaper();
  const [data, setData] = useState<LockerAnswer | null>(null);
  const [failed, setFailed] = useState<'gone' | 'load' | null>(null);
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);
  const [stopping, setStopping] = useState(false);
  const load = useCallback(async () => {
    const res = await api<LockerAnswer>(`/locker/projects/${id}`);
    setFailed(res.ok ? null : res.status === 404 || res.status === 400 ? 'gone' : 'load');
    if (res.ok) setData(res.data);
  }, [id]);
  useRefresh(load);
  if (failed === 'gone')
    return (
      <EmptyState
        title={t.gone}
        action={
          <Link href="/projects" prefetch={false} className={find.goFind}>
            {t.find}
          </Link>
        }
      />
    );
  if (!data) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={3} label={messages.common.loading} />;
  const { door, papers } = data;
  const running = door !== null && ['ASKED', 'AGREED', 'OPEN'].includes(door.state);
  const open = door?.state === 'OPEN';
  const ask = async () => {
    setBusy(true);
    setWrong(null);
    const res = await api(`/locker/projects/${id}/ask`, { method: 'POST', body: {} });
    await load();
    setBusy(false);
    if (res.ok) toast(t.sent);
    else setWrong(lockerWrong(res.error.code, messages));
  };
  const stop = async (): Promise<string | null> => {
    const res = await api(`/locker/doors/${door?.id}/close`, { method: 'POST', body: {} });
    if (!res.ok && res.error.code !== 'LOCKER_CHANGED') return lockerWrong(res.error.code, messages);
    await load();
    setStopping(false);
    toast(t.stopped);
    return null;
  };
  return (
    <div className={`${styles.page} ${styles.narrow}`}>
      <section className={styles.card} aria-label={data.name ?? words.noName}>
        <div className={styles.head}>
          <span className={styles.mark} aria-hidden="true">
            <Icon path={LOCK} size={22} strokeWidth={1.9} />
          </span>
          <div>
            <h2>{data.name ?? t.gone}</h2>
            <p>{[data.company, papers.map((p) => words.papers.names[p]).join(', ')].filter(Boolean).join(' · ')}</p>
          </div>
        </div>
        {door ? (
          <p className={styles.state}>
            <Badge tone={DOOR_TONE[door.state]}>{locker.mineState[door.state]}</Badge>
            {open && door.endsAt ? `${locker.until} ${dateText(door.endsAt)}` : null}
          </p>
        ) : null}
        {data.own ? <p className={styles.none}>{t.own}</p> : null}
        {open || data.own ? null : (
          <>
            <ol className={styles.steps} aria-label={t.how}>
              {t.steps.map((step, i) => (
                <li key={step} data-done={door && i < DONE[door.state] ? '' : undefined}>
                  {step}
                </li>
              ))}
            </ol>
            {wrong ? <OneLine className={guide.failed}>{wrong}</OneLine> : null}
            {running || papers.length === 0 ? null : (
              <Button fullWidth disabled={busy} aria-busy={busy} onClick={() => void ask()}>
                {door ? t.again : t.button}
              </Button>
            )}
          </>
        )}
        {running && !data.own ? (
          <div className={styles.acts}>
            <Button variant="secondary" fullWidth onClick={() => setStopping(true)}>
              {t.stop}
            </Button>
          </div>
        ) : null}
        {data.name ? (
          <Link href={`/projects/${id}`} prefetch={false} className={styles.link}>
            {t.see}
          </Link>
        ) : null}
      </section>
      {open && door ? (
        <>
          <p className={styles.quiet}>{t.hint}</p>
          {LOCKER_PAPERS.map((of) => {
            const files = door.files.filter((f) => f.paper === of);
            return files.length ? (
              <section key={of} className={styles.card} aria-label={words.papers.names[of]}>
                <div className={styles.head}>
                  <span className={styles.mark} aria-hidden="true">
                    <Icon path={PAPER} size={22} strokeWidth={1.7} />
                  </span>
                  <div>
                    <h2>{words.papers.names[of]}</h2>
                    <p>{locker.what[of]}</p>
                  </div>
                </div>
                <PaperFiles files={files} onOpen={paper.open} />
              </section>
            ) : null;
          })}
        </>
      ) : null}
      <p className={styles.quiet}>{t.care}</p>
      {paper.card}
      {stopping ? <AskCard danger title={t.stopAsk[0] ?? ''} sub={t.stopAsk[1] ?? ''} button={t.stop} yes={stop} onClose={() => setStopping(false)} /> : null}
    </div>
  );
}
