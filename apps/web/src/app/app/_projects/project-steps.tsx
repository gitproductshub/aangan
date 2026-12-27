'use client';

import { AMENITIES, FILE_RULES, hasContact, isRera, LIMITS, PROJECT_FILE_KINDS, PROJECT_FILES, PROJECT_STAGES, PROJECT_STEPS, PROJECT_TYPES, projectAnswerOk, type ProjectField, type ProjectFields, type ProjectFileKind, projectKinds, projectMissing, type ProjectStep } from '@aangan/validation';
import { useState } from 'react';
import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { KIND_ICON, kindsText, placeText, type ProjectFile, readyText } from '../../../components/project/project-look';
import { SelectBox } from '../../../components/SelectBox';
import { TextArea } from '../../../components/TextArea';
import { TextField } from '../../../components/TextField';
import { fill } from '../../../i18n/config';
import type { Messages } from '../../../i18n/en';
import { Ask } from '../_property/Ask';
import { CityAndArea } from '../_property/CityAndArea';
import { Pick, PickMany } from '../_property/fields';
import { PinBox } from '../_property/PinBox';
import { MediaBlocks } from '../_property/MediaBlocks';
import styles from '../_property/Property.module.css';
import { FORM_ICON } from '../_property/property-types';
import type { Files } from '../_property/useFiles';
import type { ProjectFull } from './project-types';
import own from './Projects.module.css';

const TYPE_ICON: Record<NonNullable<ProjectFields['type']>, string> = { TOWNSHIP: FORM_ICON.ESTATE, PLOTTING: KIND_ICON.PLOT, RESIDENTIAL: FORM_ICON.HOME, COMMERCIAL: FORM_ICON.SHOP };

export interface Base {
  name: ProjectFields['name'];
  type: ProjectFields['type'];
  kinds: ProjectFields['kinds'];
  stage: ProjectFields['stage'];
  readyBy: ProjectFields['readyBy'];
  rera: ProjectFields['rera'];
}
export type SetAnswers = (answers: Partial<ProjectFields>, shown?: Partial<ProjectFull>) => void;

/** What each step asks. */
const ASKS: Record<ProjectStep, ProjectField[]> = { base: ['name', 'rera', 'type', 'kinds', 'stage', 'readyBy'], place: ['cityId', 'areaId', 'areaText', 'address', 'pin'], words: ['amenities', 'about'], media: [], check: [] };

/** Why "Next" or "Send" is off, in one line: what is missing first, then what is written wrong. */
export function projectLeft(project: Partial<ProjectFields>, step: ProjectStep | undefined, { projects: t, property }: Messages): string | null {
  const missing = projectMissing({ ...project, name: project.name?.trim() || null, areaText: project.areaText?.trim() || null } as ProjectFields, step);
  if (missing[0]) return fill(missing.length > 1 ? property.missingMore : property.missing, { w: t.fields[missing[0]], n: missing.length - 1 });
  const wrong = (step ? ASKS[step] : Object.values(ASKS).flat()).find((f) => project[f] !== undefined && !projectAnswerOk(f, project[f]));
  return wrong ? fill(property.notRight, { w: t.fields[wrong] }) : null;
}

/** The RERA number of this project, not of the company (owner, 27/12/2026). */
export function ReraAsk({ value, onChange }: { value: string | null; onChange: (value: string | null) => void }) {
  const { projects: t, rera } = usePreferences().messages;
  const [left, setLeft] = useState(false);
  return (
    <Ask title={t.q.rera}>
      <TextField label={t.fields.rera} className={styles.bare} placeholder={rera.example} value={value ?? ''} maxLength={LIMITS.rera} autoComplete="off" help={t.reraHelp} onChange={(e) => onChange(e.target.value || null)} onBlur={() => setLeft(true)} error={left && value && !isRera(value) ? t.reraHint : undefined} />
    </Ask>
  );
}

/** "What are you building?": name, kinds, how far, and when it is ready. */
export function BaseStep({ project, set, developer }: { /** He says what he develops first; a builder is not asked. */ developer: boolean; project: Base; set: (answers: Partial<Base>) => void }) {
  const { messages } = usePreferences();
  const { projects: t, project: words, property } = messages;
  const [left, setLeft] = useState(false);
  const [y = '', m = ''] = project.readyBy?.split('-') ?? [];
  // Half of the answer stays here until the other half is chosen.
  const [half, setHalf] = useState({ y, m });
  const now = new Date();
  const date = (next: Partial<typeof half>) => {
    const both = { ...half, ...next };
    setHalf(both);
    set({ readyBy: both.y && both.m ? `${both.y}-${both.m}` : null });
  };
  const kinds = projectKinds(project.type);
  const none = { value: '', label: property.choose };
  const months = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'));
  const years = Array.from({ length: 11 }, (_, i) => String(now.getFullYear() + i));
  const list = (from: string[], value: string) => [...(value ? [] : [none]), ...[...new Set([...(value ? [value] : []), ...from])].sort().map((v) => ({ value: v, label: v }))];
  return (
    <>
      <Ask star title={t.q.name}>
        <TextField
          label={t.fields.name}
          className={styles.bare}
          placeholder={t.namePh}
          value={project.name ?? ''}
          maxLength={LIMITS.project}
          autoComplete="off"
          onChange={(e) => set({ name: e.target.value || null })}
          onBlur={() => setLeft(true)}
          error={hasContact(project.name) ? property.noContact : left && !projectAnswerOk('name', project.name || '') ? t.nameHint : undefined}
        />
      </Ask>
      {developer ? (
        <Ask star title={t.q.type}>
          <div role="group" aria-label={t.fields.type} className={own.types}>
            {PROJECT_TYPES.map((type) => (
              <button key={type} type="button" aria-pressed={project.type === type} className={own.type} onClick={() => set({ type, kinds: projectKinds(type).filter((k) => projectKinds(type).length === 1 || project.kinds.includes(k)) })}>
                <Icon path={TYPE_ICON[type]} size={24} strokeWidth={1.7} />
                <span>
                  <b>{words.types[type]}</b>
                  <small>{t.typeSub[type]}</small>
                </span>
              </button>
            ))}
          </div>
        </Ask>
      ) : null}
      {(developer ? project.type !== null : true) && kinds.length > 1 ? (
        <Ask star title={t.q.kinds}>
          <div role="group" aria-label={t.fields.kinds} className={own.kinds}>
            {kinds.map((k) => (
              <button key={k} type="button" aria-pressed={project.kinds.includes(k)} className={own.kind} onClick={() => set({ kinds: kinds.filter((x) => (x === k) !== project.kinds.includes(x)) })}>
                <Icon path={KIND_ICON[k]} size={24} strokeWidth={1.7} />
                {words.kinds[k]}
              </button>
            ))}
          </div>
          <p className={styles.hint}>{t.kindsHint}</p>
        </Ask>
      ) : null}
      <Ask star title={t.q.stage}>
        <Pick bare label={t.fields.stage} options={PROJECT_STAGES.map((s) => ({ value: s, label: words.stages[s] }))} value={project.stage} onChange={(stage) => set({ stage })} />
      </Ask>
      {project.stage && project.stage !== 'READY' ? (
        <Ask star title={t.q.readyBy}>
          <div className={own.month}>
            <SelectBox label={t.month} text={half.m || t.month} value={half.m} options={list(months, half.m)} onChange={(v) => date({ m: v })} />
            <SelectBox label={t.year} text={half.y || t.year} value={half.y} options={list(years, half.y)} onChange={(v) => date({ y: v })} />
          </div>
          <p className={styles.hint}>{t.readyHint}</p>
        </Ask>
      ) : null}
      <ReraAsk value={project.rera} onChange={(rera) => set({ rera })} />
    </>
  );
}

export function ProjectPlace({ project, set }: { project: ProjectFull; set: SetAnswers }) {
  const { projects: t, property } = usePreferences().messages;
  return (
    <>
      <CityAndArea value={project} set={set} />
      <Ask title={t.fields.address}>
        <div className={styles.bare}>
          <TextArea label={t.fields.address} rows={2} style={{ minHeight: 80 }} value={project.address ?? ''} maxLength={LIMITS.address} autoComplete="off" placeholder={t.addressPh} help={t.addressHelp} error={hasContact(project.address) ? property.noContact : undefined} onChange={(e) => set({ address: e.target.value || null })} />
        </div>
      </Ask>
      <Ask title={t.fields.pin}>
        <PinBox pin={project.pin} city={project.city?.en ?? null} help={t.pinHelp} onChange={(pin) => set({ pin })} />
      </Ask>
    </>
  );
}

export function ProjectWords({ project, set }: { project: ProjectFull; set: SetAnswers }) {
  const { projects: t, property } = usePreferences().messages;
  return (
    <>
      <Ask title={t.q.amenities}>
        <PickMany bare label={t.fields.amenities} options={AMENITIES.map((a) => ({ value: a, label: property.amenity[a] }))} value={project.amenities} onChange={(amenities) => set({ amenities })} />
      </Ask>
      <Ask title={t.q.about}>
        <div className={styles.bare}>
          <TextArea label={t.fields.about} placeholder={t.aboutPh} rows={5} value={project.about ?? ''} maxLength={LIMITS.description} help={property.descriptionHelp} error={hasContact(project.about) ? property.noContact : undefined} onChange={(e) => set({ about: e.target.value || null })} />
        </div>
      </Ask>
    </>
  );
}

/** Photos, floor plans, 3D design, one video and the brochure (P2 Project); of a developer the master plan too, and no floor plan where there are only plots. */
export function ProjectMedia({ project: { type, kinds }, list, files, minutes }: { project: Pick<ProjectFull, 'type' | 'kinds'>; list: readonly ProjectFile[]; files: Files<ProjectFileKind>; minutes: number | null }) {
  const { projects: t, project: words, property } = usePreferences().messages;
  const f = property.files;
  const n = (kind: ProjectFileKind) => ({ n: PROJECT_FILES[kind].most, mb: FILE_RULES[PROJECT_FILES[kind].as].bytes / 1024 / 1024 });
  return (
    <MediaBlocks
      list={list}
      files={files}
      from={t.fileFrom}
      blocks={[
        { kind: 'PHOTO', title: f.photos, hints: [fill(f.photosHelp, n('PHOTO'))] },
        ...(type ? [{ kind: 'MASTER' as const, title: words.master, hints: [t.masterHint, fill(f.photosHelp, n('MASTER'))] }] : []),
        ...(kinds.join() === 'PLOT' ? [] : [{ kind: 'PLAN' as const, title: words.plan, hints: [t.planHint, fill(f.photosHelp, n('PLAN'))] }]),
        { kind: 'DESIGN', title: words.look3d, hints: [t.designHint, fill(f.photosHelp, n('DESIGN'))] },
        { kind: 'VIDEO', title: f.video, hints: minutes === null ? [] : [`${fill(f.videoHelp, { ...n('VIDEO'), m: minutes })} ${f.videoLong}`], add: f.addVideo },
        { kind: 'BROCHURE', title: words.brochure, hints: [t.brochureHint, fill(f.papersMax, n('BROCHURE'))], add: f.addPdf },
      ]}
    />
  );
}

/** Last step: once more everything, each part with "Change". */
export function ProjectCheck({ project, onGo }: { project: ProjectFull; onGo: (step: ProjectStep) => void }) {
  const { messages, locale } = usePreferences();
  const { projects: t, project: words, property } = messages;
  const lines: Record<Exclude<ProjectStep, 'check'>, (string | null)[]> = {
    base: [project.name, project.rera, kindsText(project, words), project.stage ? words.stages[project.stage] : null, project.stage === 'READY' ? null : readyText(project, words)],
    place: [placeText(project, locale), project.address, project.pin ? t.pinSet : null],
    words: [...project.amenities.map((a) => property.amenity[a]), project.about],
    media: PROJECT_FILE_KINDS.map((kind) => {
      const n = project.files.filter((f) => f.kind === kind).length;
      return n > 0 ? `${t.files[kind]}: ${n}` : null;
    }),
  };
  return (
    <Ask title={property.check}>
      <ul className={styles.check}>
        {PROJECT_STEPS.map((step) => {
          if (step === 'check') return null;
          const wrong = projectLeft(project, step, messages);
          return (
            <li key={step}>
              <button type="button" className={styles.checkLine} onClick={() => onGo(step)}>
                <span>
                  <b>{t.parts[step]}</b>
                  {wrong ? <span className={styles.left}>{wrong}</span> : <span>{lines[step].filter(Boolean).join(' · ') || property.nothingSaid}</span>}
                </span>
                <span className={styles.changeWord}>
                  {messages.customer.change}
                  <Icon path={ICON.chevronRight} size={15} strokeWidth={2.4} />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </Ask>
  );
}
