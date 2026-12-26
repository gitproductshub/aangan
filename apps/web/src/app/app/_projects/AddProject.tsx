'use client';

import { projectAnswerOk } from '@aangan/validation';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button } from '../../../components/Button';
import { OneLine } from '../../../components/OneLine';
import { useMessages } from '../../../components/PreferencesProvider';
import { api } from '../../../lib/api';
import { endUnfinished, useUnfinished } from '../../../lib/unfinished';
import guide from '../_customer/Guide.module.css';
import { onlyLooks, useMember } from '../member-context';
import styles from '../_property/Property.module.css';
import { ProjectFrame } from './ProjectFrame';
import { ProjectPreview } from './ProjectPreview';
import { type Base, BaseStep, projectLeft } from './project-steps';
import { projectFail } from './project-types';

/** "Add project": the first answers make the draft; from there on nothing can be lost. */
export function AddProject() {
  const messages = useMessages();
  const router = useRouter();
  const member = useMember();
  const [project, setProject] = useState<Base>({ name: null, kinds: [], stage: null, readyBy: null });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useUnfinished(project.name !== null || project.kinds.length > 0 || project.stage !== null, 'page');
  const may = member.role === 'BUILDER' && !onlyLooks(member);
  useEffect(() => {
    if (!may) router.replace('/app/projects');
  }, [may, router]);
  if (!may) return null;
  const left = projectLeft(project, 'base', messages);
  const next = async () => {
    setBusy(true);
    setError(null);
    const { readyBy, ...rest } = project;
    const res = await api<{ id: string }>('/builder/projects', { method: 'POST', body: { ...rest, step: 'place', readyBy: project.stage === 'READY' || !projectAnswerOk('readyBy', readyBy) ? null : readyBy } });
    if (res.ok) {
      await endUnfinished();
      return router.replace(`/app/projects/${res.data.id}/edit`);
    }
    setBusy(false);
    setError(projectFail(res.error.code, messages));
  };
  return (
    <ProjectFrame
      step="base"
      close={messages.common.cancel}
      busy={busy}
      onClose={() => router.push('/app/projects')}
      aside={<ProjectPreview project={project} />}
      left={left}
      error={error ? <OneLine className={styles.wrongLine}>{error}</OneLine> : null}
      buttons={
        <Button className={guide.next} disabled={left !== null || busy} aria-busy={busy} onClick={() => void next()}>
          {messages.customer.next}
        </Button>
      }
    >
      <BaseStep project={project} set={(answers) => setProject((p) => ({ ...p, ...answers }))} />
    </ProjectFrame>
  );
}
