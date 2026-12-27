'use client';

import { UNIT_STATES, type UnitState } from '@aangan/validation';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Badge } from '../../../components/Chip';
import { Icon, ICON } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { KIND_ICON, typeText } from '../../../components/project/project-look';
import { PlotMap } from '../../../components/project/PlotMap';
import { sizeText } from '../../../components/project/plots';
import { SkeletonList } from '../../../components/Skeleton';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { dateText } from '../../../lib/date';
import { priceText } from '../../../lib/money';
import { ControlLines } from '../_admin/ControlLines';
import { AddText, type Column, ControlCard, ControlTable, NameCell, RowButton, useControlTable } from '../_admin/ControlTable';
import control from '../_admin/ControlTable.module.css';
import { MemberSearch } from '../_admin/ListTools';
import members from '../_admin/Members.module.css';
import { FIRST, type Place, useList } from '../_admin/useList';
import { onlyLooks, useMember } from '../member-context';
import { useRefresh } from '../_admin/useRefresh';
import customers from '../_customers/Customers.module.css';
import enquiry from '../_enquiry/Enquiry.module.css';
import { AskCard } from '../_property/AskCard';
import { PlanCard, PlanDialog } from './PlanDialog';
import type { ProjectFull } from './project-types';
import { ChangeUnit, StatusCard, UnitCard } from './UnitCards';
import { NEXT, UNIT_TONE, type UnitCounts, unitFail, type UnitLine } from './unit-types';
import styles from './Units.module.css';

interface View {
  show: UnitState | null;
  text: string;
  q: string;
  place: Place;
}
const ALL: View = { show: null, text: '', q: '', place: FIRST };
type Open = { unit: UnitLine; what: 'card' | 'change' | 'remove' | UnitState } | { what: 'plan' } | null;

/** The units of one project (P2 "Units inventory"; Phase 6.3): which are free, and booked or sold with a tap. */
export function UnitsScreen({ id }: { id: string }) {
  const { messages } = usePreferences();
  const { projects, project: words, property, site } = messages;
  const t = projects.units;
  const router = useRouter();
  const toast = useToast();
  const wide = useControlTable();
  const [project, setProject] = useState<ProjectFull | null>(null);
  const [counts, setCounts] = useState<UnitCounts | null>(null);
  const [failed, setFailed] = useState<'gone' | 'load' | null>(null);
  const [view, setView] = useState(ALL);
  const [open, setOpen] = useState<Open>(null);
  const change = (next: Partial<View>) => setView((v) => ({ ...v, place: FIRST, ...next }));
  const member = useMember();
  const looks = onlyLooks(member);
  /** A developer has plots: they stand on a map, tapped there (P3; Phase 7.4). The list is the one of a builder. */
  const land = member.role === 'DEVELOPER';
  const [asList, setAsList] = useState(false);
  const [plots, setPlots] = useState<UnitLine[] | null>(null);
  const load = useCallback(async () => {
    const [one, numbers, map] = await Promise.all([api<ProjectFull>(`/builder/projects/${id}`), api<UnitCounts>(`/builder/projects/${id}/units/counts`), land ? api<UnitLine[]>(`/builder/projects/${id}/plots`) : null]);
    if (map?.ok) setPlots(map.data);
    setFailed(one.ok ? null : one.status === 404 || one.status === 400 ? 'gone' : 'load');
    if (one.ok) setProject(one.data);
    if (numbers.ok) setCounts(numbers.data);
  }, [id, land]);
  useRefresh(load);
  const { show, q } = view;
  const list = useList<UnitLine>(`/builder/projects/${id}/units?${new URLSearchParams({ ...(show && { status: show }), ...(q && { q }) })}`, view.place, (place) => setView((v) => ({ ...v, place })));
  useEffect(() => {
    if (failed === 'gone') router.replace('/app/projects');
  }, [failed, router]);
  if (!project) return failed === 'load' ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={4} label={messages.common.loading} />;

  const again = () => void Promise.all([load(), list.load()]);
  const done = (unit: UnitLine, text: string) => {
    setOpen(null);
    toast({ name: unit.name, text });
    again();
  };
  const remove = async (unit: UnitLine): Promise<string | null> => {
    const post = (what: string) => api(`/builder/projects/${id}/units/${unit.id}/${what}`, { method: 'POST', body: {} });
    const res = await post('remove');
    if (!res.ok) return unitFail(res.error.code, messages);
    setOpen(null);
    again();
    toast({ name: unit.name, text: t.removed }, () => void post('restore').then((back) => {
      toast(back.ok ? messages.common.undone : unitFail(back.error.code, messages));
      again();
    }));
    return null;
  };

  const hasPlots = project.kinds.includes('PLOT');
  const add = looks ? null : (
    <Link href={`/app/projects/${id}/units/add`} className={control.add}>
      <AddText text={hasPlots ? projects.plots.add : t.add} />
    </Link>
  );
  const plan = looks && !project.plan.length ? null : (
    <button type="button" className={styles.planButton} onClick={() => setOpen({ what: 'plan' })}>
      {project.plan.length ? t.plan : t.planAdd}
      <Icon path={ICON.chevronRight} size={16} strokeWidth={2.2} />
    </button>
  );
  const tab = (value: UnitState | null, label: string, n: number | undefined) => (
    <button key={label} type="button" aria-pressed={show === value} className={members.tab} onClick={() => change({ show: value })}>
      {label}
      {n === undefined ? null : <span className={members.tabCount}>{n}</span>}
    </button>
  );
  const tabs = (
    <div role="group" aria-label={property.show} className={members.tabs}>
      {tab(null, messages.admin.all, counts?.total)}
      {UNIT_STATES.map((s) => tab(s, t.state[s], counts?.counts[s]))}
    </div>
  );
  const search = <MemberSearch text={view.text} q={q} label={t.search} placeholder={t.search} book onText={(text) => setView((v) => ({ ...v, text }))} onSearch={(next) => change({ q: next })} />;
  const price = (u: UnitLine) => (u.price ? priceText(u.price, site.money) : t.priceOpen);
  const size = (u: UnitLine) => (u.area ? sizeText(u.kind, u.area, words) : null);
  const none = counts?.total === 0;
  const empty = none ? { icon: KIND_ICON[hasPlots ? 'PLOT' : 'FLAT'], title: hasPlots ? projects.plots.none : t.none, sub: looks ? undefined : hasPlots ? projects.plots.noneSub : t.noneSub, action: add } : { icon: KIND_ICON.FLAT, title: t.noneHere };
  const onMap = !asList && (plots?.length ?? 0) > 0;
  const ways = plots?.length ? (
    <div role="group" aria-label={`${projects.plots.map} / ${projects.plots.list}`} className={members.tabs}>
      {[true, false].map((map) => (
        <button key={String(map)} type="button" aria-pressed={onMap === map} className={members.tab} onClick={() => setAsList(!map)}>
          {map ? projects.plots.map : projects.plots.list}
        </button>
      ))}
    </div>
  ) : null;
  const columns: Column<UnitLine>[] = [
    { label: t.number, cell: (u) => <NameCell square mark={<Icon path={KIND_ICON[u.kind]} size={18} />} name={u.name} sub={typeText(u, words, property)} /> },
    { label: t.size, width: 150, cell: (u) => size(u) ?? '—' },
    { label: t.price, width: 170, cell: (u) => <b>{price(u)}</b> },
    { label: messages.admin.status, width: 130, cell: (u) => <Badge tone={UNIT_TONE[u.status]}>{t.state[u.status]}</Badge> },
    { label: t.since, width: 130, cell: (u) => ((u.soldAt ?? u.bookedAt) ? dateText(u.soldAt ?? u.bookedAt ?? '') : '—') },
  ];
  return (
    <div className={styles.page}>
      <section className={styles.strip}>
        <span className={styles.stripIcon} aria-hidden="true">
          <Icon path={KIND_ICON[project.kinds[0] ?? 'FLAT']} size={22} strokeWidth={1.7} />
        </span>
        <span className={styles.stripText}>
          <b>{project.name ?? words.noName}</b>
          <span>{[project.units.total ? (project.units.free ? fill(words.free, { n: project.units.free, m: project.units.total }) : words.noneFree) : null, project.from ? fill(words.from, { p: priceText(project.from, site.money) }) : null].filter(Boolean).join(' · ') || t.none}</span>
        </span>
        {plan}
      </section>
      {onMap ? (
        <section className={styles.mapCard} aria-label={words.plotMap}>
          <div className={styles.mapHead}>
            {ways}
            {tabs}
            {add}
          </div>
          <p className={styles.mapHelp}>{projects.plots.help}</p>
          <PlotMap plots={plots ?? []} only={show} onPick={(unit) => setOpen({ unit, what: 'card' })} />
        </section>
      ) : wide ? (
        <ControlCard
          head={tabs}
          right={
            <div className={customers.tools}>
              {ways}
              {search}
              {none ? null : add}
            </div>
          }
        >
          <ControlTable
            list={list}
            columns={columns}
            empty={empty}
            action={{
              label: messages.admin.action,
              width: looks ? 90 : 230,
              cell: (u) => (
                <div className={styles.rowActs}>
                  {(looks ? [] : NEXT[u.status]).filter((to) => to !== 'AVAILABLE').map((to) => (
                    <RowButton key={to} text={t.act[to]} name={u.name} onClick={() => setOpen({ unit: u, what: to })} />
                  ))}
                  <button type="button" className={enquiry.arrow} aria-label={`${messages.admin.view}: ${u.name}`} onClick={() => setOpen({ unit: u, what: 'card' })}>
                    <Icon path={ICON.chevronRight} size={16} strokeWidth={2.2} />
                  </button>
                </div>
              ),
            }}
          />
        </ControlCard>
      ) : (
        <>
          {ways}
          {tabs}
          {none ? null : search}
          <ControlLines
            list={list}
            add={none ? undefined : (add ?? undefined)}
            empty={empty}
            line={(u) => ({
              mark: <Icon path={KIND_ICON[u.kind]} size={20} strokeWidth={1.7} />,
              name: u.name,
              badge: { tone: UNIT_TONE[u.status], text: t.state[u.status] },
              sub: <p className={styles.lineSub}>{[typeText(u, words, property), size(u)].filter(Boolean).join(' · ')}</p>,
              third: <p className={styles.linePrice}>{price(u)}</p>,
            })}
            onOpen={(unit) => setOpen({ unit, what: 'card' })}
          />
        </>
      )}
      {open === null ? null : open.what === 'plan' ? looks ? (
        <PlanCard plan={project.plan} onClose={() => setOpen(null)} />
      ) : (
        <PlanDialog
          projectId={id}
          plan={project.plan}
          onClose={() => setOpen(null)}
          onDone={() => {
            setOpen(null);
            toast(t.saved);
            again();
          }}
        />
      ) : 'unit' in open ? (
        open.what === 'card' ? (
          <UnitCard unit={open.unit} looks={looks} onClose={() => setOpen(null)} onTo={(to) => setOpen({ unit: open.unit, what: to })} onChange={() => setOpen({ unit: open.unit, what: 'change' })} onRemove={() => setOpen({ unit: open.unit, what: 'remove' })} />
        ) : open.what === 'change' ? (
          <ChangeUnit projectId={id} unit={open.unit} onClose={() => setOpen(null)} onDone={() => done(open.unit, t.saved)} />
        ) : open.what === 'remove' ? (
          <AskCard danger title={fill(t.remove[0] ?? '', { n: open.unit.name })} sub={t.remove[1] ?? ''} button={property.remove} yes={() => remove(open.unit)} onClose={() => setOpen(null)} />
        ) : (
          <StatusCard projectId={id} unit={open.unit} to={open.what} onClose={() => { setOpen(null); again(); }} onDone={() => done(open.unit, t.done[open.what as UnitState])} />
        )
      ) : null}
    </div>
  );
}
