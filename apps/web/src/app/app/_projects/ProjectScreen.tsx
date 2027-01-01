'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Badge } from '../../../components/Chip';
import { Icon, ICON } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { KIND_ICON } from '../../../components/project/project-look';
import { SkeletonList } from '../../../components/Skeleton';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { dateText } from '../../../lib/date';
import { REFRESH_EVENT } from '../../../lib/live';
import { MEGAPHONE } from '../../../lib/page-icons';
import { endUnfinished } from '../../../lib/unfinished';
import { onlyLooks, useMember } from '../member-context';
import { useRefresh } from '../_admin/useRefresh';
import { AskCard } from '../_property/AskCard';
import { BIN, PEN } from '../_property/DeleteDraft';
import { SEND } from '../_property/Drafts';
import styles from '../_property/Property.module.css';
import { Act } from '../_property/PropertyView';
import { WorkCard } from '../_developer/WorkCard';
import { ProjectBrokers, ProjectVendors } from '../_agreement/WithBroker';
import { CompanyFirst } from './CompanyFirst';
import { FillIn } from './FillIn';
import { Promote } from './Promote';
import own from './Units.module.css';
import { projectFail, type ProjectFull, PROJECT_TONE } from './project-types';
import { ProjectView } from './ProjectView';
import { useProjectSummary } from './useProjects';


/** One project of the own company: how it stands, everything about it, and what can be done with it. */
export function ProjectScreen({ id }: { id: string }) {
  const { messages } = usePreferences();
  const { projects: t, property } = messages;
  const router = useRouter();
  const toast = useToast();
  const [project, setProject] = useState<ProjectFull | null>(null);
  const [failed, setFailed] = useState<'gone' | 'load' | null>(null);
  const [asking, setAsking] = useState<'edit' | 'remove' | null>(null);
  const [sending, setSending] = useState(false);
  const { summary } = useProjectSummary();
  const member = useMember();
  const looks = onlyLooks(member);
  /** The link to send is the builder's (Part 6). */
  const builder = member.role === 'BUILDER';
  const load = useCallback(async () => {
    const res = await api<ProjectFull>(`/builder/projects/${id}`);
    setFailed(res.ok ? null : res.status === 404 || res.status === 400 ? 'gone' : 'load');
    if (res.ok) setProject(res.data);
  }, [id]);
  useRefresh(load);
  const away = failed === 'gone';
  useEffect(() => {
    if (away && !asking) router.replace('/app/projects');
  }, [away, asking, router]);
  if (failed === 'load' && !project) return <LoadFailed onRetry={() => void load()} />;
  if (!project || away) return <SkeletonList rows={4} label={messages.common.loading} />;

  const { status } = project;
  const edit = `/app/projects/${id}/edit`;
  const draft = status === 'DRAFT';
  const complete = draft && project.complete;
  const company = summary?.company !== false;
  const [title, sub] = complete ? t.ready : t.now[status];
  const date = status === 'WAITING' ? project.sentAt : project.approvedAt;
  const post = (what: string) => api<{ undo: boolean }>(`/builder/projects/${id}/${what}`, { method: 'POST', body: {} });
  const send = async () => {
    setSending(true);
    const res = await post('send');
    await load();
    setSending(false);
    toast(res.ok ? t.sent : projectFail(res.error.code, messages));
  };
  const reopen = async (): Promise<string | null> => {
    const res = await post('reopen');
    if (!res.ok) return projectFail(res.error.code, messages);
    await endUnfinished();
    router.push(edit);
    return null;
  };
  const remove = async (): Promise<string | null> => {
    const res = await post('remove');
    // Already deleted on another device: that is what was asked.
    if (!res.ok && res.error.code !== 'PROJECT_GONE') return projectFail(res.error.code, messages);
    const back = async () => {
      const again = await post('restore');
      toast(again.ok ? messages.common.undone : projectFail(again.error.code, messages));
      window.dispatchEvent(new Event(REFRESH_EVENT));
    };
    toast(t.removed, res.ok && res.data.undo ? () => void back() : undefined);
    await endUnfinished();
    router.push('/app/projects');
    return null;
  };
  const plots = project.kinds.includes('PLOT');
  return (
    <>
      {complete && !company ? <CompanyFirst /> : null}
      <ProjectView
        project={project}
        state={<Badge tone={complete ? 'warn' : PROJECT_TONE[status]}>{complete ? t.state.READY : t.state[status]}</Badge>}
        side={
          <>
          {looks ? null : (
          <section className={`${styles.card} ${styles.part}`}>
            <h3 className={styles.partTitle}>{title}</h3>
            <p className={styles.nowText}>{date ? fill(sub ?? '', { d: dateText(date) }) : sub}</p>
            {project.rejectReason ? (
              <p className={styles.why}>
                <b>{property.why}</b>
                {project.rejectReason}
              </p>
            ) : null}
            <div className={styles.acts}>
              {complete ? <Act icon={SEND} text={property.send} first disabled={sending || !company} onClick={() => void send()} /> : null}
              {draft ? (
                <Link href={edit} className={complete ? styles.act : `${styles.act} ${styles.first}`}>
                  {complete ? property.edit : property.goOn}
                  <Icon path={ICON.chevronRight} size={18} strokeWidth={2.2} />
                </Link>
              ) : (
                <Act icon={PEN} text={status === 'REJECTED' ? property.fix : property.edit} first={status === 'REJECTED'} onClick={() => setAsking('edit')} />
              )}
              {status === 'LIVE' && !member.team ? (
                <Link href="/app/promote" className={styles.act}>
                  <Icon path={MEGAPHONE} size={18} strokeWidth={1.9} />
                  {messages.promote.title}
                </Link>
              ) : null}
              <Act icon={BIN} text={property.remove} red onClick={() => setAsking('remove')} />
            </div>
          </section>
          )}
          {looks || draft ? null : <FillIn project={project} onDone={load} />}
          <Link href={`/app/projects/${id}/units`} className={own.units} prefetch={false}>
            <span aria-hidden="true">
              <Icon path={KIND_ICON[project.kinds[0] ?? 'FLAT']} size={22} strokeWidth={1.7} />
            </span>
            <span>
              <b>{plots ? t.plots.title : t.units.open}</b>
              <small>{project.units.total ? fill(messages.project.free, { n: project.units.free, m: project.units.total }) : plots ? t.plots.openSub : looks ? t.units.sub : t.units.openSub}</small>
            </span>
            <Icon path={ICON.chevronRight} size={18} strokeWidth={2.4} />
          </Link>
          {builder ? null : <WorkCard project={project} looks={looks} onDone={load} />}
          {member.team ? null : <ProjectBrokers id={id} live={status === 'LIVE'} />}
          {member.team ? null : <ProjectVendors id={id} live={status === 'LIVE'} />}
          {status === 'LIVE' && !looks && builder ? <Promote id={id} name={project.name ?? ''} /> : null}
          </>
        }
      />
      {asking === 'edit' ? <AskCard title={t.editAsk.title} sub={status === 'LIVE' ? t.editAsk.live : t.editAsk.sub} button={status === 'REJECTED' ? property.fix : property.edit} yes={reopen} onClose={() => setAsking(null)} /> : null}
      {asking === 'remove' ? <AskCard danger title={t.removeAsk.title} sub={status === 'LIVE' ? t.removeAsk.live : t.removeAsk.sub} button={property.remove} yes={remove} onClose={() => setAsking(null)} /> : null}
    </>
  );
}
