'use client';

import { type ProjectKind, projectKinds, unitAnswerOk, unitHasBhk, UNITS } from '@aangan/validation';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Button } from '../../../components/Button';
import { Icon } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { OneLine } from '../../../components/OneLine';
import { usePreferences } from '../../../components/PreferencesProvider';
import { KIND_ICON } from '../../../components/project/project-look';
import { YARD } from '../../../components/project/plots';
import { SkeletonList } from '../../../components/Skeleton';
import { TextField } from '../../../components/TextField';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { priceText } from '../../../lib/money';
import { endUnfinished, useUnfinished } from '../../../lib/unfinished';
import help from '../_help/Help.module.css';
import { Ask, Star } from '../_property/Ask';
import { CountPick, NumberField, Pick } from '../_property/fields';
import property from '../_property/Property.module.css';
import projects from './Projects.module.css';
import type { ProjectFull } from './project-types';
import { type NamesAsk, type NamesHow, unitNames } from './unit-names';
import { unitFail } from './unit-types';
import styles from './Units.module.css';

export function AddUnits({ id }: { id: string }) {
  const { messages } = usePreferences();
  const router = useRouter();
  const [project, setProject] = useState<ProjectFull | null>(null);
  const [failed, setFailed] = useState(false);
  // Read once: a form that is being filled in never changes by itself.
  const load = useCallback(async () => {
    const res = await api<ProjectFull>(`/builder/projects/${id}`);
    if (res.ok) setProject(res.data);
    else if (res.status === 404 || res.status === 400) router.replace('/app/projects');
    setFailed(!res.ok);
  }, [id, router]);
  useEffect(() => void load(), [load]);
  return project ? <Form project={project} /> : failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={4} label={messages.common.loading} />;
}

/** Bungalows and shops stand in a row, flats and offices on floors. */
const usual = (kind: ProjectKind): NamesHow => (kind === 'FLAT' || kind === 'OFFICE' ? 'floors' : 'row');

/** One unit, or a whole tower at once: what it is, which numbers, how big and what it costs. */
function Form({ project }: { project: ProjectFull }) {
  const { messages } = usePreferences();
  const { project: words, site, property: p } = messages;
  const t = messages.projects.units;
  const land = messages.projects.plots;
  const router = useRouter();
  const toast = useToast();
  const only = project.kinds.length === 1 ? (project.kinds[0] ?? null) : null;
  const [kind, setKind] = useState<ProjectKind | null>(only);
  const [bhk, setBhk] = useState<number | null>(null);
  const [names, setNames] = useState<NamesAsk>({ how: only ? usual(only) : 'floors', block: '', from: 1, to: null, each: null, one: '' });
  const [area, setArea] = useState<number | null>(null);
  const [price, setPrice] = useState<number | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useUnfinished(dirty, 'page', { hold: busy });
  const touched = <T,>(set: (value: T) => void) => (value: T) => {
    setDirty(true);
    setError(null);
    set(value);
  };
  const ask = touched((next: Partial<NamesAsk>) => setNames((now) => ({ ...now, ...next })));
  /** A plot is typed in square yards; everything is kept in square feet. */
  const plot = kind === 'PLOT';
  const feet = plot && area !== null ? area * YARD : area;
  const list = unitNames(names);
  const { missing } = t;
  const left = !kind ? missing.kind : !list ? (names.how === 'one' && names.one.trim() ? missing.name : missing.names) : list.length > UNITS.once ? missing.tooMany : !unitAnswerOk('area', feet) ? missing.size : !unitAnswerOk('price', price) ? missing.price : null;
  const units = `/app/projects/${project.id}/units`;
  const save = async () => {
    setBusy(true);
    setError(null);
    const res = await api<{ added: number; there: number }>(`/builder/projects/${project.id}/units`, { method: 'POST', body: { kind, names: list, bhk: kind && unitHasBhk(kind) ? bhk : null, area: feet, price } });
    if (!res.ok) {
      setBusy(false);
      setError(unitFail(res.error.code, messages));
      return;
    }
    const { added, there } = res.data;
    toast(added === 0 ? fill(t.there, { n: there }) : added === 1 ? t.addedOne : fill(t.added, { n: added }));
    await endUnfinished();
    router.replace(units);
  };
  const number = (label: string, value: number | null, set: (value: number | null) => void, digits = 3) => <NumberField label={label} digits={digits} value={value} onChange={set} />;
  return (
    <div className={help.form}>
      <div className={help.column}>
        <Ask star title={t.q.kind}>
          <div role="group" aria-label={t.q.kind} className={`${projects.kinds} ${styles.kinds}`}>
            {projectKinds(project.type).map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={k === kind}
                className={projects.kind}
                onClick={() => {
                  touched(setKind)(k);
                  if (names.how !== 'one') ask({ how: usual(k) });
                }}
              >
                <Icon path={KIND_ICON[k]} size={24} strokeWidth={1.7} />
                {words.one[k]}
              </button>
            ))}
          </div>
        </Ask>
        {kind && unitHasBhk(kind) ? (
          <Ask title={t.q.rooms}>
            <CountPick bare label={t.q.rooms} from={1} to={5} names={Object.fromEntries([1, 2, 3, 4, 5].map((n) => [n, fill(p.bhkOf, { n })]))} more={p.higher} moreLabel={p.fields.bhk} value={bhk} onChange={touched(setBhk)} />
          </Ask>
        ) : null}
        <Ask star title={t.q.names}>
          <Pick bare label={t.q.names} options={(plot ? (['row', 'one'] as const) : (['floors', 'row', 'one'] as const)).map((value) => ({ value, label: t.how[value] }))} value={names.how} onChange={(how) => how && ask({ how })} />
          {names.how === 'one' ? (
            <TextField label={t.number} placeholder={plot ? land.onePh : t.onePh} value={names.one} maxLength={UNITS.name} autoComplete="off" onChange={(e) => ask({ one: e.target.value })} />
          ) : (
            <>
              <div className={styles.numbers}>
                <TextField label={plot ? land.row : t.block} placeholder={t.blockPh} value={names.block} maxLength={8} autoComplete="off" onChange={(e) => ask({ block: e.target.value })} />
                {names.how === 'floors' ? number(t.perFloor, names.each, (each) => ask({ each }), 2) : null}
                {number(names.how === 'floors' ? t.fromFloor : t.first, names.from, (from) => ask({ from }), names.how === 'floors' ? 2 : 4)}
                {number(names.how === 'floors' ? t.toFloor : t.last, names.to, (to) => ask({ to }), names.how === 'floors' ? 2 : 4)}
              </div>
              {list && list.length <= UNITS.once ? (
                <p className={styles.preview} role="status">
                  {fill(plot ? land.preview : t.preview, { a: list[0] ?? '', b: list.at(-1) ?? '', n: list.length })}
                </p>
              ) : null}
            </>
          )}
        </Ask>
      </div>
      <div className={help.column}>
        <Ask title={t.q.money}>
          <NumberField label={plot ? land.size : t.sizeSqft} digits={plot ? 7 : 8} value={area} onChange={touched(setArea)} error={unitAnswerOk('area', feet) ? undefined : missing.size} />
          <NumberField label={t.priceEach} prefix="₹" digits={10} value={price} onChange={touched(setPrice)} help={price && unitAnswerOk('price', price) ? priceText(price, site.money) : t.priceHint} error={unitAnswerOk('price', price) ? undefined : missing.price} />
          <p className={property.hint}>{site.one.money}</p>
        </Ask>
        <div className={`${property.card} ${property.foot}`}>
          {error ? (
            <OneLine className={property.wrongLine} role="alert">
              {error}
            </OneLine>
          ) : null}
          {left ? (
            <OneLine className={property.leftLine} role="status">
              <Star /> {left}
            </OneLine>
          ) : null}
          <Button fullWidth disabled={left !== null || busy} aria-busy={busy} onClick={() => void save()}>
            {list && !left && list.length > 1 ? fill(plot ? land.addMany : t.addMany, { n: list.length }) : list && !left ? (plot ? land.addOne : t.addOne) : plot ? land.add : t.add}
          </Button>
        </div>
      </div>
    </div>
  );
}
