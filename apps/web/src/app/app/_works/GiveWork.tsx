'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { placeText } from '../../../components/project/project-look';
import { SkeletonList } from '../../../components/Skeleton';
import { api } from '../../../lib/api';
import { ProjectPicture } from '../_agreement/AboutPicture';
import { ToBroker } from '../_agreement/ToBroker';
import enquiry from '../_enquiry/Enquiry.module.css';
import type { ProjectFull } from '../_projects/project-types';
import property from '../_property/Property.module.css';

/** The work on a project to a vendor (P6 "Builder apne project ke liye vendor chun sake", V4-2; Phase 6.8): first a vendor, then the work and its price, then the last look. */
export function GiveWork({ id }: { id: string }) {
  const { messages, locale } = usePreferences();
  const { share, work } = messages.agreement;
  const router = useRouter();
  const [project, setProject] = useState<ProjectFull | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    const res = await api<ProjectFull>(`/builder/projects/${id}`);
    if (!res.ok && res.status !== 0 && res.status < 500) return router.replace('/app/projects');
    // Only for one that is up: its page says how it stands.
    if (res.ok && res.data.status !== 'LIVE') return router.replace(`/app/projects/${id}`);
    setFailed(!res.ok);
    if (res.ok) setProject(res.data);
  }, [id, router]);
  useEffect(() => void load(), [load]);
  if (!project) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={4} label={messages.common.loading} />;
  const which = (
    <section className={`${property.card} ${enquiry.line}`} aria-label={share.glimpse}>
      <span className={enquiry.shot}>
        <ProjectPicture cover={project.cover} kind={project.kinds[0]} />
      </span>
      <span className={enquiry.lineText}>
        <b>{project.name}</b>
        <span className={enquiry.lineSub}>{placeText(project, locale)}</span>
      </span>
    </section>
  );
  return <ToBroker kind="WORK" purpose="SELL" price={null} which={which} quiet={work.hidden} list={`/builder/projects/${id}/vendors/choose?`} send={(given) => api<{ id: string }>(`/builder/projects/${id}/vendors`, { method: 'POST', body: given })} />;
}
