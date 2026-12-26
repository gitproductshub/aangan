'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { BrokerFace } from '../../../components/broker/BrokerFace';
import { EmptyState } from '../../../components/EmptyState';
import { Icon, ICON } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { ProjectLook } from '../../../components/project/ProjectLook';
import type { ProjectFile } from '../../../components/project/project-look';
import look from '../../../components/property/Look.module.css';
import { SkeletonList } from '../../../components/Skeleton';
import { api } from '../../../lib/api';
import { rememberPage } from '../../app/_agreement/then';
import styles from './Property.module.css';
import site from './Site.module.css';
import { directoryPath } from './site-links';
import type { SiteProject } from './site-types';
import { useAnswer } from './useAnswer';

/** It was taken down or deleted, or its company cannot work now. */
export function ProjectGone() {
  const { project: t, site: s } = usePreferences().messages;
  return (
    <div className={`${site.wrap} ${site.page}`}>
      <h1 className="visually-hidden">{t.gone}</h1>
      <EmptyState
        title={t.gone}
        sub={t.goneSub}
        action={
          <Link href={directoryPath('builders')} className={site.soonGo}>
            {s.builders.back}
          </Link>
        }
      />
    </div>
  );
}

/** The page of one project for everybody (P2, "Project detail page"; Phase 6.3): the same as in the panels; beside it the company and the brochure. */
export function ProjectScreen({ id, initial, loggedIn }: { id: string; initial: SiteProject | null; loggedIn: boolean }) {
  const { messages } = usePreferences();
  const t = messages.project;
  const { data: project, failed, gone, again } = useAnswer(initial, `/site/projects/${id}`);
  const [papers, setPapers] = useState<ProjectFile[] | null>(null);
  const some = loggedIn && project !== null && project.brochures > 0;
  useEffect(() => {
    if (!some) return;
    void api<ProjectFile[]>(`/site/projects/${id}/brochures`).then((res) => {
      if (res.ok) setPapers(res.data);
    });
  }, [some, id]);
  if (gone) return <ProjectGone />;
  if (!project) return <div className={`${site.wrap} ${site.page}`}>{failed ? <LoadFailed onRetry={again} /> : <SkeletonList rows={5} label={messages.common.loading} />}</div>;
  const { company } = project;
  const home = `/builders/${company.id}`;
  return (
    <div className={`${site.wrap} ${styles.page}`}>
      <Link href={home} className={styles.back} prefetch={false}>
        <Icon path={ICON.chevronLeft} size={16} strokeWidth={2.4} />
        {company.name}
      </Link>
      <div className={styles.under}>
        <ProjectLook
          project={project}
          side={
            <>
              <div className={look.contact}>
                <div className={look.person}>
                  <BrokerFace name={company.name} photo={company.logo} />
                  <div>
                    <p>{t.makes}</p>
                    <p>{company.name}</p>
                    {company.rera ? <span>{messages.site.builders.verified}</span> : null}
                  </div>
                </div>
                <hr />
                {papers?.map((f) => (
                  <a key={f.id} href={f.url} target="_blank" rel="noreferrer" className={look.ask}>
                    {t.openPdf}
                  </a>
                ))}
                {project.brochures > 0 && !loggedIn ? (
                  <>
                    <Link href="/login" prefetch={false} className={look.ask} onClick={() => rememberPage(`/projects/${id}`)}>
                      {t.pdfLogin}
                    </Link>
                    <p className={look.note}>{t.pdfNote}</p>
                  </>
                ) : null}
                <Link href={home} prefetch={false} className={look.ask}>
                  {t.seeCompany}
                </Link>
              </div>
              <p className={look.money}>{messages.site.one.money}</p>
            </>
          }
        />
      </div>
    </div>
  );
}
