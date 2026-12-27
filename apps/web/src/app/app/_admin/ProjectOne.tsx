'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useState } from 'react';
import { Badge } from '../../../components/Chip';
import { EmptyState } from '../../../components/EmptyState';
import { Icon, ICON } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { useToast } from '../../../components/Toast';
import { api } from '../../../lib/api';
import { dateText, timeText } from '../../../lib/date';
import { initials } from '../../../lib/panel-nav';
import { endUnfinished } from '../../../lib/unfinished';
import { RUPEE } from '../_developer/money-types';
import { PROJECT_TONE } from '../_projects/project-types';
import { ProjectView } from '../_projects/ProjectView';
import units from '../_projects/Units.module.css';
import styles from '../_property/Property.module.css';
import { Act } from '../_property/PropertyView';
import { TICK } from './ControlTable';
import { Fact } from './InfoCard';
import look from './Listings.module.css';
import { RoleAndCity } from './MemberRows';
import members from './Members.module.css';
import { STOP } from './MembersTop';
import type { AdminProjectFull } from './project-types';
import { ReasonDialog } from './ReasonDialog';
import { useRefresh } from './useRefresh';

/** Super Admin: one project in full, with its company, and the decision right beside it (Phase 6.2). */
export function AdminProject({ id }: { id: string }) {
  const { messages } = usePreferences();
  const { projects, listings: t, admin } = messages;
  const words = projects.admin;
  const router = useRouter();
  const toast = useToast();
  const [project, setProject] = useState<AdminProjectFull | null>(null);
  const [failed, setFailed] = useState<'gone' | 'load' | null>(null);
  const [open, setOpen] = useState<'approve' | 'reject' | null>(null);
  const load = useCallback(async () => {
    const res = await api<AdminProjectFull>(`/admin/projects/${id}`);
    setFailed(res.ok ? null : res.status === 404 || res.status === 400 ? 'gone' : 'load');
    if (res.ok) setProject(res.data);
  }, [id]);
  useRefresh(load);
  if (failed === 'gone') return <EmptyState title={words.gone} sub={t.noneSub} />;
  if (!project) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={4} label={messages.common.loading} />;
  const { owner, status, test } = project;
  const waits = status === 'WAITING';
  const down = status === 'LIVE';
  const whose = (
    <>
      <span className={`${members.avatar} ${members.square}`} aria-hidden="true">
        {initials(owner.company ?? owner.fullName)}
      </span>
      <span className={members.whoText}>
        <span className={members.lineName}>{owner.company ?? owner.fullName}</span>
        <RoleAndCity role={owner.role} city={owner.city} />
      </span>
    </>
  );
  return (
    <>
      <ProjectView
        project={project}
        state={<Badge tone={PROJECT_TONE[status]}>{t.state[status]}</Badge>}
        side={
          <>
          {owner.role === 'DEVELOPER' ? (
            <Link href={`/app/projects/${id}/money`} className={units.units} prefetch={false}>
              <span aria-hidden="true">
                <Icon path={RUPEE} size={22} strokeWidth={1.9} />
              </span>
              <span>
                <b>{messages.projectMoney.title}</b>
                <small>{messages.projectMoney.ofMember}</small>
              </span>
              <Icon path={ICON.chevronRight} size={18} strokeWidth={2.4} />
            </Link>
          ) : null}
          <section className={`${styles.card} ${styles.part}`}>
            <h3 className={styles.partTitle}>{words.company}</h3>
            {test ? (
              // A test account (Switch panel): no member page and no email.
              <div className={look.owner}>
                {whose}
                <Badge tone="warn">{messages.switchPanel.tag}</Badge>
              </div>
            ) : (
              <Link href={`/app/members/${owner.id}`} prefetch={false} className={look.owner} aria-label={`${t.openMember}: ${owner.fullName}`}>
                {whose}
                <span className={members.go}>
                  <Icon path={ICON.chevronRight} size={18} strokeWidth={2.4} />
                </span>
              </Link>
            )}
            <dl className={members.facts}>
              <Fact label={t.owner}>{owner.fullName}</Fact>
              {test ? null : (
                <Fact label={admin.email}>
                  <span className={look.wrap}>{owner.email}</span>
                </Fact>
              )}
              {owner.phone ? <Fact label={admin.phone}>{owner.phone}</Fact> : null}
              <Fact label={messages.myCompany.rera}>{owner.rera ?? words.noRera}</Fact>
              {(
                [
                  [t.sentOn, project.sentAt],
                  [t.liveSince, down ? project.approvedAt : null],
                ] as const
              ).map(([label, at]) =>
                at ? (
                  <Fact key={label} label={label}>
                    {dateText(at)}, {timeText(at)}
                  </Fact>
                ) : null,
              )}
            </dl>
            {project.rejectReason ? (
              <p className={styles.why}>
                <b>{t.reason}</b>
                {project.rejectReason}
              </p>
            ) : null}
            <div className={styles.acts}>
              {waits ? (
                <>
                  <Act icon={TICK} text={admin.approve} first onClick={() => setOpen('approve')} />
                  <Act icon={STOP} text={admin.reject} onClick={() => setOpen('reject')} />
                </>
              ) : null}
              {down ? <Act icon={STOP} text={t.down} red onClick={() => setOpen('reject')} /> : null}
            </div>
          </section>
          </>
        }
      />
      {open ? (
        <ReasonDialog
          title={open === 'approve' ? words.approveTitle : down ? words.downTitle : t.rejectTitle}
          sub={`${project.name}, ${owner.company ?? owner.fullName}. ${open === 'approve' ? words.approveSub : down ? words.downSub : words.rejectSub}`}
          button={open === 'approve' ? admin.approve : down ? t.down : admin.reject}
          noReason={open === 'approve'}
          danger={down}
          send={(reason) => api(`/admin/projects/${id}/${open}`, { method: 'POST', body: open === 'reject' ? { reason } : {} })}
          onClose={() => setOpen(null)}
          onDone={() => {
            toast(open === 'approve' ? words.approved : t.rejected);
            // From the queue: on to the next one that waits.
            if (waits) void endUnfinished().then(() => router.push(test ? '/app/switch-panel' : '/app/projects?show=WAITING'));
            else {
              setOpen(null);
              void load();
            }
          }}
        />
      ) : null}
    </>
  );
}
