'use client';

import Link from 'next/link';
import { useCallback, useState } from 'react';
import { EmptyState } from '../../../components/EmptyState';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { ProjectCompany } from '../../../components/project/ProjectCompany';
import { ProjectLook } from '../../../components/project/ProjectLook';
import { DeveloperAsk } from '../../../components/project/DeveloperAsk';
import look from '../../../components/property/Look.module.css';
import { SkeletonList } from '../../../components/Skeleton';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import type { SiteProject } from '../../(site)/_site/site-types';
import { useRefresh } from '../_admin/useRefresh';
import { takeTap } from '../_agreement/then';
import { ContactBox } from '../_enquiry/ContactCard';
import { wordsOf } from '../_enquiry/enquiry-types';
import styles from './Find.module.css';

/** One project of a builder for a customer (Phase 6.5): the same page as on the website; here the enquiry, the number of the company and the visit. */
export function FoundProject({ id }: { id: string }) {
  const { messages } = usePreferences();
  const { project: t, find: f } = messages;
  const [shown, setShown] = useState<{ project: SiteProject; asked: string | null } | null>(null);
  const [failed, setFailed] = useState<'gone' | 'load' | null>(null);
  // Tapped on the website: it goes on here.
  const [tapped, setTapped] = useState(false);
  const load = useCallback(async () => {
    const [res, asked] = await Promise.all([api<SiteProject>(`/site/projects/${id}`), api<{ id: string | null }>(`/enquiries/of-project/${id}`)]);
    setFailed(res.ok && asked.ok ? null : !res.ok && (res.status === 404 || res.status === 400) ? 'gone' : 'load');
    if (!res.ok || !asked.ok) return;
    const tap = takeTap(id);
    setTapped((before) => tap === 'number' || before);
    setShown({ project: res.data, asked: asked.data.id });
  }, [id]);
  useRefresh(load);
  if (failed === 'gone')
    return (
      <EmptyState
        title={t.gone}
        sub={t.goneSub}
        action={
          <Link href="/app/find" className={styles.goFind}>
            {f.title}
          </Link>
        }
      />
    );
  if (!shown) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={4} label={messages.common.loading} />;
  const { project, asked } = shown;
  const words = wordsOf(messages, 'builder');
  return (
    <ProjectLook
      panel
      project={project}
      askPapers={
        <Link href={`/app/locker/${id}`} prefetch={false} className={look.ask}>
          {t.papers.ask}
        </Link>
      }
      side={
        <>
          <ContactBox
            about={{ projectId: id }}
            asked={asked}
            words={words}
            start={tapped}
            head={(e) => (
              <>
                <ProjectCompany company={project.company} />
                {e?.contact ? <p className={look.note}>{fill(messages.enquiry.ofProject.talk, { n: e.contact })}</p> : null}
              </>
            )}
          >
            <Link href={`/builders/${project.company.id}`} prefetch={false} className={look.ask}>
              {t.seeCompany}
            </Link>
          </ContactBox>
          {project.type ? <DeveloperAsk words={t.invest} href={`/app/invest/${id}`} /> : null}
          <p className={look.money}>{messages.site.one.money}</p>
        </>
      }
    />
  );
}
