'use client';

import { isPercent, type ProjectWork, projectWorks, WORK_STATES, type WorkState } from '@aangan/validation';
import Link from 'next/link';
import { useState } from 'react';
import { Button } from '../../../components/Button';
import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { PROGRESS_ICON } from '../../../components/project/ProgressPart';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { dayDate } from '../../../lib/date';
import { DialogFrame } from '../_admin/DialogFrame';
import { LOCK } from '../_diary/DiaryFrame';
import { PAPER } from '../_locker/PaperFiles';
import type { ProjectFull } from '../_projects/project-types';
import units from '../_projects/Units.module.css';
import { NumberField, Pick } from '../_property/fields';
import property from '../_property/Property.module.css';
import { Act } from '../_property/PropertyView';
import { RUPEE, workFail } from './money-types';
import styles from './Money.module.css';

/** Beside the project of a developer (P3 Project; Phase 7.5): how far the work is, with one button to say it, and the way to its money and its papers. */
export function WorkCard({ project, looks, onDone }: { project: ProjectFull; looks: boolean; onDone: () => Promise<void> }) {
  const { messages } = usePreferences();
  const { projectMoney: money, project: words } = messages;
  const t = money.work;
  const [open, setOpen] = useState(false);
  const { progress } = project;
  return (
    <>
      {looks ? null : (
        <section className={`${property.card} ${property.part}`} aria-label={t.title}>
          <h3 className={property.partTitle}>{t.title}</h3>
          <p className={property.nowText}>{progress ? `${progress.percent}%. ${fill(words.progress.on, { d: dayDate(progress.day) })}` : t.none}</p>
          <div className={property.acts}>
            <Act icon={PROGRESS_ICON} text={t.say} onClick={() => setOpen(true)} />
          </div>
        </section>
      )}
      <Link href={`/app/projects/${project.id}/money`} className={units.units} prefetch={false}>
        <span aria-hidden="true">
          <Icon path={RUPEE} size={22} strokeWidth={1.9} />
        </span>
        <span>
          <b>{money.title}</b>
          <small>{money.openSub}</small>
        </span>
        <Icon path={ICON.chevronRight} size={18} strokeWidth={2.4} />
      </Link>
      <Link href={`/app/projects/${project.id}/locker`} className={units.units} prefetch={false}>
        <span aria-hidden="true">
          <Icon path={LOCK} size={22} strokeWidth={1.9} />
        </span>
        <span>
          <b>{messages.locker.title}</b>
          <small>{looks ? messages.locker.sub : messages.locker.openSub}</small>
        </span>
        <Icon path={ICON.chevronRight} size={18} strokeWidth={2.4} />
      </Link>
      {looks ? null : (
        <Link href={`/app/projects/${project.id}/summary`} className={units.units} prefetch={false}>
          <span aria-hidden="true">
            <Icon path={PAPER} size={22} strokeWidth={1.9} />
          </span>
          <span>
            <b>{messages.summary.open}</b>
            <small>{messages.summary.openSub}</small>
          </span>
          <Icon path={ICON.chevronRight} size={18} strokeWidth={2.4} />
        </Link>
      )}
      {open ? <WorkDialog project={project} onClose={() => setOpen(false)} onDone={onDone} /> : null}
    </>
  );
}

function WorkDialog({ project, onClose, onDone }: { project: ProjectFull; onClose: () => void; onDone: () => Promise<void> }) {
  const { messages } = usePreferences();
  const { project: words } = messages;
  const t = messages.projectMoney.work;
  const toast = useToast();
  const [percent, setPercent] = useState<number | null>(project.progress?.percent ?? null);
  const [works, setWorks] = useState<Partial<Record<ProjectWork, WorkState>>>(() => Object.fromEntries((project.progress?.works ?? []).map((w) => [w.work, w.state])));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const can = projectWorks(project.type, project.kinds);
  const save = async () => {
    setBusy(true);
    setError(null);
    const said = Object.fromEntries(can.flatMap((work) => (works[work] ? [[work, works[work]]] : [])));
    const res = await api(`/developer/projects/${project.id}/progress`, { method: 'POST', body: { percent, works: said } });
    if (!res.ok) {
      setBusy(false);
      return setError(workFail(res.error.code, messages));
    }
    await onDone();
    onClose();
    toast(t.saved);
  };
  return (
    <DialogFrame title={t.title} wide="text" busy={busy} error={error} onClose={onClose}>
      <p className={property.nowText}>{t.sub}</p>
      <NumberField label={t.percent} digits={3} value={percent} error={percent !== null && !isPercent(percent) ? t.percentWrong : undefined} onChange={setPercent} />
      <div className={styles.meter} aria-hidden="true">
        <i style={{ width: `${Math.min(100, percent ?? 0)}%` }} />
      </div>
      <div className={styles.works}>
        {can.map((work) => (
          <Pick key={work} label={words.progress.works[work]} options={WORK_STATES.map((value) => ({ value, label: words.progress.states[value] }))} value={works[work] ?? null} onChange={(state) => setWorks((now) => ({ ...now, [work]: state ?? undefined }))} />
        ))}
      </div>
      <Button fullWidth disabled={busy || !isPercent(percent)} aria-busy={busy} onClick={() => void save()}>
        {t.save}
      </Button>
    </DialogFrame>
  );
}
