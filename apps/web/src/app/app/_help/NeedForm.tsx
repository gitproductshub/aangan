'use client';

import { hasContact, isNeedNote, isRupees, LIMITS, type ListingPurpose, MOST_NEEDS, purposeFits } from '@aangan/validation';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Button } from '../../../components/Button';
import { EmptyState } from '../../../components/EmptyState';
import { Icon } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { OneLine } from '../../../components/OneLine';
import { OptionGroup } from '../../../components/OptionGroup';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SelectBox } from '../../../components/SelectBox';
import { SkeletonList } from '../../../components/Skeleton';
import { TextArea } from '../../../components/TextArea';
import { useToast } from '../../../components/Toast';
import { api } from '../../../lib/api';
import { priceText, rupees } from '../../../lib/money';
import { endUnfinished, useUnfinished } from '../../../lib/unfinished';
import { PIN } from '../_admin/MemberRows';
import { moreAnswers, moreFor, noWish, type Wish, withPurpose, withType } from '../_find/find-types';
import find from '../_find/Find.module.css';
import { useLists } from '../_find/useLists';
import { Ask, Star } from '../_property/Ask';
import { NumberField, Pick } from '../_property/fields';
import property from '../_property/Property.module.css';
import { type Entry, nameIn, typeIcon } from '../_property/property-types';
import { useMember } from '../member-context';
import styles from './Help.module.css';
import { bodyOf, helpWrong, type Need, wishOf } from './help-types';

/** Change one requirement: it is read first. */
export function EditNeed({ id }: { id: string }) {
  const { messages } = usePreferences();
  const [need, setNeed] = useState<Need | null>(null);
  const [failed, setFailed] = useState<'gone' | 'load' | null>(null);
  const load = useCallback(async () => {
    const res = await api<Need>(`/requirements/${id}`);
    setFailed(res.ok ? null : res.status === 404 || res.status === 400 ? 'gone' : 'load');
    if (res.ok) setNeed(res.data);
  }, [id]);
  useEffect(() => void load(), [load]);
  if (failed === 'gone') return (
      <EmptyState
        title={messages.help.wrong.GONE}
        action={
          <Link href="/app/requirements" className={find.goFind}>
            {messages.help.pages.requirements[0]}
          </Link>
        }
      />
    );
  if (!need) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={4} label={messages.common.loading} />;
  return <NeedForm need={need} />;
}

/** A requirement in small cards, one subject each (owner, 25/12/2026): the same questions as the filters of the search. */
export function NeedForm({ need }: { need?: Need }) {
  const { messages, locale } = usePreferences();
  const t = messages.help.need;
  const p = messages.property;
  const router = useRouter();
  const toast = useToast();
  const { role } = useMember();
  const [wish, setWish] = useState<Wish>(() => (need ? wishOf(need) : noWish('SELL')));
  const [note, setNote] = useState(need?.note ?? '');
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { types, cities, areas } = useLists(wish.cityId, need ? null : (cityId) => setWish((w) => (w.cityId ? w : { ...w, cityId })));
  useUnfinished(dirty, 'page', { hold: busy });
  const change = (next: (w: Wish) => Wish) => {
    setDirty(true);
    setError(null);
    setWish(next);
  };
  const rent = wish.purpose === 'RENT';
  const { min, max } = wish;
  const money = (n: number) => (rent ? rupees(n) : priceText(n, messages.money));
  const minGood = min === null || (isRupees(min) && (max === null || min <= max));
  const noteGood = note.trim() === '' || isNeedNote(note.trim());
  const left = !wish.typeId ? t.kindMissing : !wish.cityId ? t.cityMissing : max === null || !isRupees(max) ? t.maxMissing : !minGood ? t.minWrong : !noteGood ? t.wordsWrong : null;
  const answers = moreAnswers(messages);
  const asked = moreFor(wish, role);

  const named = (list: Entry[]) => list.map((e) => ({ value: e.id, label: nameIn(e, locale) }));
  const nameOf = (list: Entry[], id: string | null, none: string) => {
    const found = list.find((e) => e.id === id);
    return found ? nameIn(found, locale) : none;
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    const res = await api(need ? `/requirements/${need.id}` : '/requirements', { method: 'POST', body: bodyOf(wish, note) });
    if (!res.ok) {
      setBusy(false);
      setError(helpWrong(res.error.code, messages.help.wrong, MOST_NEEDS));
      return;
    }
    toast(t.saved);
    await endUnfinished();
    router.replace('/app/requirements');
  };

  return (
    <div className={styles.form}>
      <div className={styles.column}>
        <Ask title={t.q.kind} star>
          {role === 'DEVELOPER' ? null : (
            <OptionGroup
              label={messages.find.forWhat}
              options={[
                { value: 'SELL', label: messages.find.buy },
                { value: 'RENT', label: messages.find.rent },
              ]}
              value={wish.purpose}
              onChange={(next: ListingPurpose) => change((w) => withPurpose(w, next))}
            />
          )}
          <div role="group" aria-label={messages.find.kind} className={property.types}>
            {types
              .filter((type) => purposeFits(wish.purpose, type.form ?? 'OTHER'))
              .map((type) => (
                <button key={type.id} type="button" aria-pressed={type.id === wish.typeId} className={`${property.type} ${styles.kind}`} onClick={() => change((w) => withType(w, type))}>
                  <span className={property.typeMark}>
                    <Icon path={typeIcon(type.id, type.form)} size={24} strokeWidth={1.7} />
                  </span>
                  {nameIn(type, locale)}
                </button>
              ))}
          </div>
        </Ask>
      </div>
      <div className={styles.column}>
        <Ask title={t.q.place} star>
          <div className={styles.pair}>
            <SelectBox className={styles.choose} label={p.city} icon={PIN} text={nameOf(cities, wish.cityId, p.city)} value={wish.cityId ?? ''} options={[...(wish.cityId ? [] : [{ value: '', label: p.city }]), ...named(cities)]} onChange={(v) => change((w) => ({ ...w, cityId: v || null, areaId: null }))} />
            <SelectBox className={styles.choose} label={messages.find.area} text={nameOf(areas, wish.areaId, messages.find.allAreas)} value={wish.areaId ?? ''} options={[{ value: '', label: messages.find.allAreas }, ...named(areas)]} onChange={(v) => change((w) => ({ ...w, areaId: v || null }))} />
          </div>
        </Ask>
        <Ask title={t.q.budget} star>
          <div className={styles.pair}>
            <NumberField label={t.min} prefix="₹" digits={10} value={min} onChange={(n) => change((w) => ({ ...w, min: n }))} help={min ? money(min) : undefined} error={minGood ? undefined : t.minWrong} />
            <NumberField label={t.max} prefix="₹" digits={10} value={max} onChange={(n) => change((w) => ({ ...w, max: n }))} help={max ? money(max) : undefined} error={max === null ? t.maxMissing : undefined} />
          </div>
        </Ask>
        {asked.length > 0 ? (
          <Ask title={t.q.more}>
            {asked.map((key) => (
              <Pick
                key={key}
                label={p.fields[key]}
                options={answers[key].map(([value, label]) => ({ value, label }))}
                value={wish.more[key] ?? null}
                onChange={(value) =>
                  change((w) => {
                    const more = { ...w.more, [key]: value };
                    if (value === null) delete more[key];
                    return { ...w, more };
                  })
                }
              />
            ))}
          </Ask>
        ) : null}
        <Ask title={t.q.words}>
          <div className={property.bare}>
            <TextArea
              label={t.q.words}
              rows={3}
              style={{ minHeight: 88 }}
              value={note}
              placeholder={role === 'DEVELOPER' ? messages.developerHome.needPh : t.wordsPh}
              help={t.wordsHelp}
              error={hasContact(note) ? t.wordsWrong : undefined}
              maxLength={LIMITS.note}
              autoComplete="off"
              onChange={(e) => {
                setDirty(true);
                setNote(e.target.value);
              }}
            />
          </div>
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
          <Button fullWidth disabled={left !== null || busy || (need !== undefined && !dirty)} aria-busy={busy} onClick={() => void save()}>
            {t.save}
          </Button>
        </div>
      </div>
    </div>
  );
}
