'use client';

import { PROJECT_FIELDS, PROJECT_FILES, PROJECT_STEPS, projectAnswerOk, type ProjectField, type ProjectFields, type ProjectStep } from '@aangan/validation';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Button } from '../../../components/Button';
import { LoadFailed } from '../../../components/LoadFailed';
import { OneLine } from '../../../components/OneLine';
import { useMessages } from '../../../components/PreferencesProvider';
import type { ProjectFile } from '../../../components/project/project-look';
import { SkeletonList } from '../../../components/Skeleton';
import { useToast } from '../../../components/Toast';
import { api } from '../../../lib/api';
import { endUnfinished } from '../../../lib/unfinished';
import guide from '../_customer/Guide.module.css';
import { StepBack } from '../_customer/GuideBack';
import styles from '../_property/Property.module.css';
import { LeaveBack } from '../_property/StepBack';
import { useFiles } from '../_property/useFiles';
import { useSaved } from '../_property/useSaved';
import { CompanyFirst } from './CompanyFirst';
import { ProjectFrame } from './ProjectFrame';
import { ProjectPreview } from './ProjectPreview';
import { BaseStep, ProjectCheck, projectLeft, ProjectMedia, ProjectPlace, ProjectWords, type SetAnswers } from './project-steps';
import { projectFail, type ProjectFull } from './project-types';
import { useProjectSummary } from './useProjects';

type Waiting = Partial<ProjectFields> & { step?: ProjectStep };
const fit = (body: Waiting): Waiting => Object.fromEntries(Object.entries(body).filter(([key, value]) => !PROJECT_FIELDS.includes(key as ProjectField) || projectAnswerOk(key as ProjectField, value)));

/** The steps of a project that is a draft: every answer is saved by itself, and it opens where the builder stopped. */
export function EditProject({ id }: { id: string }) {
  const messages = useMessages();
  const { projects: t, property } = messages;
  const router = useRouter();
  const toast = useToast();
  const { one: project, setOne, failed, load, saved, change, flush } = useSaved<ProjectFull, Waiting>(`/builder/projects/${id}`, fit);
  const setFiles = useCallback((next: (files: ProjectFile[]) => ProjectFile[]) => setOne((p) => (p ? { ...p, files: next(p.files) } : p)), [setOne]);
  const { summary } = useProjectSummary();
  const minutes = summary?.videoMinutes ?? null;
  const files = useFiles(`/builder/projects/${id}`, PROJECT_FILES, project?.files ?? [], setFiles, minutes, summary?.photos);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const page = `/app/projects/${id}`;
  // Not there (any more), or already sent: its own page says so.
  const elsewhere = failed === 'gone' ? '/app/projects' : project && project.status !== 'DRAFT' && !busy ? page : null;
  useEffect(() => {
    if (elsewhere) router.replace(elsewhere);
  }, [elsewhere, router]);
  if (failed === 'load') return <LoadFailed onRetry={() => void load()} />;
  if (!project || elsewhere) return <SkeletonList rows={4} label={messages.common.loading} />;

  const { step } = project;
  const at = PROJECT_STEPS.indexOf(step);
  const last = step === 'check';
  const go = (to: ProjectStep | undefined) => {
    if (!to) return;
    setError(null);
    change({ step: to }, { step: to });
    void flush();
  };
  const set: SetAnswers = (answers, shown = {}) => {
    setError(null);
    change(shown, answers);
  };
  const left = projectLeft(project, last ? undefined : step, messages);
  const ready = left === null;
  const company = summary?.company !== false;

  const close = async () => {
    setBusy(true);
    const [ok, all] = await Promise.all([flush(), files.settled()]);
    setBusy(false);
    // Shown there, with "Try again".
    if (!all) return go('media');
    if (!ok) return setError(messages.customer.saveFail);
    toast(property.draftKept);
    await endUnfinished();
    router.push('/app/projects');
  };
  const send = async () => {
    setBusy(true);
    setError(null);
    const res = (await flush()) ? await api(`/builder/projects/${id}/send`, { method: 'POST', body: {} }) : null;
    if (res?.ok) {
      toast(t.sent);
      await endUnfinished();
      return router.replace(page);
    }
    setBusy(false);
    setError(projectFail(res?.error.code, messages));
  };

  return (
    <ProjectFrame
      step={step}
      close={property.saveClose}
      busy={busy}
      onClose={() => void close()}
      state={
        <span className={styles.saved} data-state={saved} role="status">
          {saved === 'saved' ? property.saved : saved === 'saving' ? property.saving : property.notSaved}
        </span>
      }
      aside={<ProjectPreview project={project} />}
      left={left}
      notes={
        <>
          {last && ready && company ? <p className={styles.hint}>{t.sendHint}</p> : null}
          {files.busy && (busy || last) ? (
            <p className={styles.hint} role="status">
              {property.files.wait}
            </p>
          ) : null}
        </>
      }
      error={error ? <OneLine className={styles.wrongLine}>{error}</OneLine> : null}
      buttons={
        <>
          {at > 0 ? (
            <Button variant="secondary" className={guide.back} disabled={busy} onClick={() => go(PROJECT_STEPS[at - 1])}>
              {messages.customer.back}
            </Button>
          ) : null}
          {last ? (
            <Button className={guide.next} disabled={!ready || !company || busy || files.busy} aria-busy={busy} onClick={() => void send()}>
              {property.send}
            </Button>
          ) : (
            <Button className={guide.next} disabled={!ready || busy} onClick={() => go(PROJECT_STEPS[at + 1])}>
              {messages.customer.next}
            </Button>
          )}
        </>
      }
    >
      {at > 0 ? <StepBack key={step} onBack={() => go(PROJECT_STEPS[at - 1])} /> : <LeaveBack notSaved={saved === 'failed'} />}
      {step === 'base' ? <BaseStep project={project} set={set} developer={project.type !== null} /> : null}
      {step === 'place' ? <ProjectPlace project={project} set={set} /> : null}
      {step === 'words' ? <ProjectWords project={project} set={set} /> : null}
      {step === 'media' ? <ProjectMedia project={project} list={project.files} files={files} minutes={minutes} /> : null}
      {last && !company ? <CompanyFirst /> : null}
      {last ? <ProjectCheck project={project} onGo={go} /> : null}
    </ProjectFrame>
  );
}
