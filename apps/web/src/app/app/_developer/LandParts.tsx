'use client';

import { isLandPaper, isPaperDay, isRera, LAND, LAND_PAPER_STATES, LAND_PAPERS, type LandFields, type LandPaper, type PaperLine } from '@aangan/validation';
import { Badge } from '../../../components/Chip';
import { Icon } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { TextField } from '../../../components/TextField';
import { dayDate, dayOf, typeDay } from '../../../lib/date';
import { LOCK } from '../_diary/DiaryFrame';
import { Pick } from '../_property/fields';
import styles from './Land.module.css';
import { PAPER_TONE, type PaperState, stateOf } from './land-types';

/** NA, TP, permission and RERA in one small line: how far each is, by its colour and read out. */
export function PaperMarks({ land }: { land: LandFields }) {
  const t = usePreferences().messages.lands;
  return (
    <ul className={styles.marks}>
      {LAND_PAPERS.map((paper) => (
        <li key={paper} data-state={stateOf(land, paper)} aria-label={`${t.papers[paper]}: ${t.state[stateOf(land, paper)]}`}>
          {t.papers[paper]}
        </li>
      ))}
    </ul>
  );
}

export function PaperBadge({ state }: { state: PaperState }) {
  return <Badge tone={PAPER_TONE[state]}>{usePreferences().messages.lands.state[state]}</Badge>;
}

/** "Only for you": who can see the land bank and who can not. */
export function OnlyYou() {
  const t = usePreferences().messages.lands;
  return (
    <section className={styles.safe} aria-label={t.safe}>
      <span aria-hidden="true">
        <Icon path={LOCK} size={20} strokeWidth={1.9} />
      </span>
      <p>
        <b>{t.safe}</b>
        {t.safeSub}
      </p>
    </section>
  );
}

/** A paper while it is being written: the day as it is typed, "15/04/2026". */
export interface PaperDraft {
  state: PaperLine['state'];
  no: string;
  on: string;
}
export const draftPaper = ({ state, no, on }: PaperLine): PaperDraft => ({ state, no: no ?? '', on: on ? dayDate(on) : '' });
export const paperOf = ({ state, no, on }: PaperDraft): PaperLine => (state === null ? { state, no: null, on: null } : { state, no: no.trim() || null, on: on ? dayOf(on) : null });
export const paperGood = (paper: LandPaper, draft: PaperDraft) => isLandPaper(paper, paperOf(draft));

/** How far one paper is; its number and its day only once there is something to say. */
export function PaperFields({ paper, bare, value, onChange }: { paper: LandPaper; bare?: boolean; value: PaperDraft; onChange: (next: PaperDraft) => void }) {
  const t = usePreferences().messages.lands;
  const { state, no, on } = value;
  const noWrong = no.trim() !== '' && paper === 'RERA' && !isRera(no);
  return (
    <div className={styles.paper}>
      <Pick label={t.papersLong[paper]} bare={bare} options={(['NONE', ...LAND_PAPER_STATES] as const).map((s) => ({ value: s, label: t.state[s] }))} value={state ?? 'NONE'} onChange={(next) => onChange({ ...value, state: next === null || next === 'NONE' ? null : next })} />
      {state ? (
        <div className={styles.paperMore}>
          <TextField label={t.no[paper]} value={no} maxLength={LAND.no} autoComplete="off" error={noWrong ? t.wrongNo : undefined} onChange={(e) => onChange({ ...value, no: e.target.value })} />
          <TextField label={state === 'APPLIED' ? t.onApplied : state === 'REFUSED' ? t.onRefused : t.on} value={on} inputMode="numeric" autoComplete="off" placeholder={t.dayPh} error={on.length === 10 && !isPaperDay(dayOf(on)) ? t.wrongDay : undefined} onChange={(e) => onChange({ ...value, on: typeDay(e.target.value) })} />
        </div>
      ) : null}
    </div>
  );
}
