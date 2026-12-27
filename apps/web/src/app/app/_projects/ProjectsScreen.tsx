'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Badge } from '../../../components/Chip';
import { ListFooter } from '../../../components/ListFooter';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { ProjectTile } from '../../../components/project/ProjectTile';
import { Tiles } from '../../../components/property/PropertyTile';
import { SkeletonList } from '../../../components/Skeleton';
import { fill } from '../../../i18n/config';
import { dateText } from '../../../lib/date';
import { SECTION_ICON } from '../../../lib/panel-nav';
import { AddText, Nothing } from '../_admin/ControlTable';
import control from '../_admin/ControlTable.module.css';
import members from '../_admin/Members.module.css';
import { onlyLooks, useMember } from '../member-context';
import { FIRST, type Place, useList } from '../_admin/useList';
import styles from '../_property/Property.module.css';
import { CompanyFirst } from './CompanyFirst';
import { PROJECT_STATES, PROJECT_TONE, type ProjectLine, type ProjectStatus } from './project-types';
import { useProjectSummary } from './useProjects';

type Tab = 'ALL' | ProjectStatus;
/** Coming back from a project shows the same tab and page (this tab of the browser). */
let kept: { tab: Tab; place: Place } = { tab: 'ALL', place: FIRST };

/** "My projects" (P2 Project): what the company builds, as the cards that everybody sees. */
export function ProjectsScreen({ units = false }: { /** The Plus: a tap goes to the units of a project. */ units?: boolean }) {
  const { messages } = usePreferences();
  const { projects: t, property } = messages;
  const [view, setView] = useState(kept);
  const show = (next: typeof kept) => {
    kept = next;
    setView(next);
  };
  const { tab } = view;
  const list = useList<ProjectLine>(`/builder/projects${tab === 'ALL' ? '' : `?status=${tab}`}`, view.place, (place) => show({ tab, place }));
  const { items, pager } = list;
  const { summary } = useProjectSummary();
  const counts = summary?.counts;
  const all = counts && PROJECT_STATES.reduce((n, s) => n + counts[s], 0);
  const tabs: [Tab, string, number | undefined][] = [['ALL', messages.admin.all, all], ...PROJECT_STATES.filter((s) => counts?.[s] || s === tab).map((s) => [s, t.state[s], counts?.[s]] as [Tab, string, number | undefined])];
  const member = useMember();
  const looks = onlyLooks(member);
  const add = looks ? null : (
    <Link href="/app/projects/add" className={control.add}>
      <AddText text={t.add} />
    </Link>
  );
  return (
    <div className={styles.mine}>
      {summary && !summary.company && !looks ? <CompanyFirst /> : null}
      {units ? <h2 className={styles.whichTitle}>{t.units.which}</h2> : null}
      <div className={styles.head}>
        <div role="group" aria-label={property.show} className={`${members.tabs} ${styles.tabs}`}>
          {tabs.map(([value, label, n]) => (
            <button key={value} type="button" aria-pressed={value === tab} className={members.tab} onClick={() => show({ tab: value, place: FIRST })}>
              {label}
              {n === undefined ? null : <span className={members.tabCount}>{n}</span>}
            </button>
          ))}
        </div>
        {items?.length ? add : null}
      </div>
      {!items ? (
        list.failed ? (
          <LoadFailed onRetry={() => void list.load()} />
        ) : (
          <SkeletonList rows={3} label={messages.common.loading} />
        )
      ) : items.length === 0 ? (
        <div className={`${styles.card} ${styles.none}`}>
          <Nothing icon={SECTION_ICON.projects} title={tab === 'ALL' ? t.none : t.noneHere} sub={tab === 'ALL' ? (looks ? messages.myTeam.noLive : member.role === 'DEVELOPER' ? t.developer.noneSub : t.noneSub) : undefined} />
          {add}
        </div>
      ) : (
        <>
          <div className={styles.countRow}>
            <p className={styles.count}>{fill(messages.pagination.showing, { a: pager.from, b: pager.to, n: pager.total })}</p>
          </div>
          <Tiles panel>
            {items.map((p) => (
              <li key={p.id}>
                <ProjectTile line={p} href={`/app/projects/${p.id}${units ? '/units' : ''}`} state={<Badge tone={PROJECT_TONE[p.status]}>{t.state[p.status]}</Badge>} note={fill(t.changedOn, { d: dateText(p.updatedAt) })} />
              </li>
            ))}
          </Tiles>
          <div className={styles.listFoot}>
            <ListFooter {...pager} />
          </div>
        </>
      )}
    </div>
  );
}
