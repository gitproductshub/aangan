'use client';

import { AREA_UNITS, type AreaUnit, isDiaryText, LAND, LAND_PAPERS, landAnswerOk, type LandFields, type LandPaper, landSizeFits, LIMITS, type Pin } from '@aangan/validation';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button } from '../../../components/Button';
import { EmptyState } from '../../../components/EmptyState';
import { LoadFailed } from '../../../components/LoadFailed';
import { OneLine } from '../../../components/OneLine';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SelectBox } from '../../../components/SelectBox';
import { SkeletonList } from '../../../components/Skeleton';
import { TextArea } from '../../../components/TextArea';
import { TextField } from '../../../components/TextField';
import { useToast } from '../../../components/Toast';
import { goBack } from '../../../lib/page-before';
import { endUnfinished, useUnfinished } from '../../../lib/unfinished';
import find from '../_find/Find.module.css';
import help from '../_help/Help.module.css';
import { Ask, Star } from '../_property/Ask';
import { NumberField } from '../_property/fields';
import { PinBox } from '../_property/PinBox';
import property from '../_property/Property.module.css';
import styles from './Land.module.css';
import { type LandLine, landWrong } from './land-types';
import { draftPaper, type PaperDraft, PaperFields, paperOf } from './LandParts';
import { saveLand, useLand } from './useLands';

interface Draft {
  name: string;
  place: string;
  address: string;
  surveys: string;
  size: number | null;
  unit: AreaUnit;
  pin: Pin | null;
  note: string;
  papers: Record<LandPaper, PaperDraft>;
}
const NOTHING: PaperDraft = { state: null, no: '', on: '' };
const NEW: Draft = { name: '', place: '', address: '', surveys: '', size: null, unit: 'VIGHA', pin: null, note: '', papers: { NA: NOTHING, TP: NOTHING, PERMIT: NOTHING, RERA: NOTHING } };
const each = <A, B>(papers: Record<LandPaper, A>, to: (paper: A) => B) => Object.fromEntries(LAND_PAPERS.map((p) => [p, to(papers[p])])) as Record<LandPaper, B>;
const draftOf = (l: LandLine): Draft => ({ name: l.name, place: l.place, address: l.address ?? '', surveys: l.surveys ?? '', size: l.size, unit: l.unit ?? 'VIGHA', pin: l.pin, note: l.note ?? '', papers: each(l.papers, draftPaper) });
const landOf = (d: Draft): LandFields => ({
  name: d.name.trim(),
  place: d.place.trim(),
  address: d.address.trim() || null,
  surveys: d.surveys.trim() || null,
  size: d.size,
  unit: d.size === null ? null : d.unit,
  pin: d.pin,
  note: isDiaryText(d.note) ? d.note : null,
  papers: each(d.papers, paperOf),
});

/** Instead of a land that is still on its way, or gone. */
export function NoLand({ failed, onRetry }: { failed: 'gone' | 'load' | null; onRetry: () => void }) {
  const { messages } = usePreferences();
  if (failed === 'gone')
    return (
      <EmptyState
        title={messages.lands.gone}
        action={
          <Link href="/app/land" className={find.goFind}>
            {messages.lands.title}
          </Link>
        }
      />
    );
  return failed ? <LoadFailed onRetry={onRetry} /> : <SkeletonList rows={4} label={messages.common.loading} />;
}

export function EditLand({ id }: { id: string }) {
  const { land, failed, load } = useLand(id);
  // Read once: a form that is being filled in never changes by itself.
  useEffect(() => void load(), [load]);
  return land ? <LandForm was={land} /> : <NoLand failed={failed} onRetry={() => void load()} />;
}

/** Write down a land, or change it: a name and a place are enough. */
export function LandForm({ was }: { was?: LandLine }) {
  const { messages } = usePreferences();
  const t = messages.lands;
  const p = messages.property;
  const router = useRouter();
  const toast = useToast();
  const [draft, setDraft] = useState<Draft>(() => (was ? draftOf(was) : NEW));
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useUnfinished(dirty, 'page', { hold: busy });
  const set = (next: Partial<Draft>) => {
    setDirty(true);
    setError(null);
    setDraft((now) => ({ ...now, ...next }));
  };
  const land = landOf(draft);
  const wrong = (['name', 'place', 'surveys', 'size', 'papers'] as const).find((field) => !landAnswerOk(field, land[field]) || (field === 'size' && !landSizeFits(land)));
  const missing = wrong ? t.missing[wrong] : null;

  const save = async () => {
    setBusy(true);
    setError(null);
    const res = await saveLand(was?.id ?? null, land);
    if (!res.ok) {
      setBusy(false);
      setError(landWrong(res.error.code, t));
      return;
    }
    toast(t.saved);
    await endUnfinished();
    if (was) goBack(`/app/land/${was.id}/edit`, router.replace);
    else router.replace(`/app/land/${res.data.id}`);
  };

  return (
    <div className={help.form}>
      <div className={help.column}>
        <Ask title={t.q.what} star>
          <TextField label={t.name} value={draft.name} maxLength={LAND.name} autoComplete="off" placeholder={t.namePh} onChange={(e) => set({ name: e.target.value })} />
          <TextField label={t.place} value={draft.place} maxLength={LIMITS.city} autoComplete="off" placeholder={t.placePh} onChange={(e) => set({ place: e.target.value })} />
        </Ask>
        <Ask title={t.q.size}>
          <TextField label={t.survey} value={draft.surveys} maxLength={LAND.surveys} autoComplete="off" placeholder={t.surveyPh} help={t.surveyHelp} onChange={(e) => set({ surveys: e.target.value })} />
          <div className={property.sizeRow}>
            <NumberField label={t.size} value={draft.size} decimals digits={8} onChange={(size) => set({ size })} error={wrong === 'size' ? t.missing.size : undefined} />
            <SelectBox label={t.unit} className={`${property.unit} ${styles.unit}`} text={p.units[draft.unit]} value={draft.unit} options={AREA_UNITS.map((u) => ({ value: u, label: p.units[u] }))} onChange={(v) => set({ unit: AREA_UNITS.find((u) => u === v) ?? 'VIGHA' })} />
          </div>
        </Ask>
        <Ask title={t.q.where}>
          <TextField label={t.address} value={draft.address} maxLength={LIMITS.address} autoComplete="off" placeholder={t.addressPh} onChange={(e) => set({ address: e.target.value })} />
          <PinBox pin={draft.pin} city={null} onChange={(pin) => set({ pin })} />
        </Ask>
      </div>
      <div className={help.column}>
        <Ask title={t.q.papers}>
          {LAND_PAPERS.map((paper) => (
            <PaperFields key={paper} paper={paper} value={draft.papers[paper]} onChange={(next) => set({ papers: { ...draft.papers, [paper]: next } })} />
          ))}
        </Ask>
        <Ask title={t.q.note}>
          <TextArea label={t.noteLabel} rows={3} value={draft.note} placeholder={t.notePh} maxLength={LIMITS.diaryText} autoComplete="off" onChange={(e) => set({ note: e.target.value })} />
        </Ask>
        <div className={`${property.card} ${property.foot}`}>
          {error ? (
            <OneLine className={property.wrongLine} role="alert">
              {error}
            </OneLine>
          ) : null}
          {missing ? (
            <OneLine className={property.leftLine} role="status">
              <Star /> {missing}
            </OneLine>
          ) : null}
          <Button fullWidth disabled={missing !== null || busy || (was !== undefined && !dirty)} aria-busy={busy} onClick={() => void save()}>
            {t.save}
          </Button>
        </div>
      </div>
    </div>
  );
}
