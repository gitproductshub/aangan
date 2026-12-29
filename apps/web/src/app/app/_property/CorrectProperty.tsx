'use client';

import { FILE_RULES, firstUnit, floorsFit, LISTING_FIELDS, type ListingFields, type ListingStep } from '@aangan/validation';
import { useRouter } from 'next/navigation';
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { Button } from '../../../components/Button';
import { EmptyState } from '../../../components/EmptyState';
import { LoadFailed } from '../../../components/LoadFailed';
import { OneLine } from '../../../components/OneLine';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { smallPhoto } from '../../../lib/shrink';
import { endUnfinished, useUnfinished } from '../../../lib/unfinished';
import { upload } from '../../../lib/upload';
import type { AdminListingFull } from '../_admin/listing-types';
import { ReasonDialog } from '../_admin/ReasonDialog';
import { StepBack } from '../_customer/GuideBack';
import guide from '../_customer/Guide.module.css';
import { ForWho } from './ForWho';
import { MediaBlocks } from './MediaBlocks';
import { Preview } from './Preview';
import styles from './Property.module.css';
import { type Entry, type ListingFile, wordsFor } from './property-types';
import { DescriptionCard, DetailsStep, PartsList, PlaceStep, PriceStep, type StepProps, whatIsLeft } from './steps';
import { TypeCards } from './TypeCards';
import type { Files } from './useFiles';

/** The description stands on the first page; whose it is only its broker says. */
type Part = Exclude<ListingStep, 'owner' | 'words'>;
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * "Put it right" for a member who called (P7; Phase 9.7): the parts of "Add property", opened one by one. Nothing goes to the server until "Save" with its
 * reason; then all of it at once, and a property that is Live stays Live. Only a new photo goes at once, with a reason of its own.
 */
export function CorrectProperty({ id }: { id: string }) {
  const { messages } = usePreferences();
  const { listingHelp: h, listings: a } = messages;
  const router = useRouter();
  const toast = useToast();
  const [was, setWas] = useState<AdminListingFull | null>(null);
  const [now, setNow] = useState<AdminListingFull | null>(null);
  const [failed, setFailed] = useState<'gone' | 'load' | null>(null);
  const [types, setTypes] = useState<Entry[] | null>(null);
  const [part, setPart] = useState<Part | null>(null);
  const [saving, setSaving] = useState(false);
  const [adding, setAdding] = useState<File[] | null>(null);
  const load = useCallback(async () => {
    const res = await api<AdminListingFull>(`/admin/listings/${id}`);
    setFailed(res.ok ? null : res.status === 404 || res.status === 400 ? 'gone' : 'load');
    if (!res.ok) return;
    setWas(res.data);
    setNow(res.data);
  }, [id]);
  useEffect(() => {
    void load();
    void api<Entry[]>('/lists/PROPERTY').then((res) => res.ok && setTypes(res.data));
  }, [load]);

  const answers = was && now ? Object.fromEntries([...LISTING_FIELDS].filter((field) => !same(now[field], was[field])).map((field) => [field, now[field]])) : {};
  const photos = was && now && !same(now.files.map((f) => f.id), was.files.map((f) => f.id)) ? now.files.filter((f) => f.kind === 'PHOTO').map((f) => f.id) : null;
  const changed = Object.keys(answers).length > 0 || photos !== null;
  useUnfinished(changed, 'page');
  const page = `/app/listings/${id}`;
  const elsewhere = was !== null && ['SOLD', 'REJECTED'].includes(was.status);
  useEffect(() => {
    if (elsewhere) router.replace(page);
  }, [elsewhere, router, page]);
  if (failed === 'gone') return <EmptyState title={a.gone} sub={a.noneSub} />;
  if (!was || !now || elsewhere) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={4} label={messages.common.loading} />;

  const t = wordsFor(messages.property, now);
  const set: StepProps['set'] = (next: Partial<ListingFields>, shown = {}) => setNow((l) => (l ? { ...l, ...next, ...shown } : l));
  const pickType = (type: Entry) => {
    const unit = firstUnit(type.form ?? 'OTHER');
    const measured = unit && unit !== firstUnit(now.form ?? 'OTHER') && unit !== now.unit ? { unit, size: null } : {};
    setNow({ ...now, typeId: type.id, type, form: type.form, ...measured });
    open(null);
  };
  const open = (next: Part | null) => {
    setPart(next);
    window.scrollTo({ top: 0 });
  };
  // What was open before may stay open; a part that is opened must be right.
  const left = whatIsLeft(now, part ?? undefined, t);
  const before = now.typeId === was.typeId ? whatIsLeft(was, part ?? undefined, t) : null;
  const wrong = left !== null && (left !== before || !floorsFit(now)) ? left : null;

  /** The photos: order and what goes away wait for "Save"; a new one asks its reason and goes. */
  const show = (files: ListingFile[]) => setNow({ ...now, files: [...files, ...now.files.filter((f) => f.kind !== 'PHOTO')] });
  const mine = now.files.filter((f) => f.kind === 'PHOTO');
  const files: Files<'PHOTO'> = {
    kinds: { PHOTO: { as: 'PHOTO', most: FILE_RULES.PHOTO.most } },
    jobs: [],
    busy: false,
    minutes: null,
    add: (_, chosen) => {
      const room = chosen.slice(0, Math.max(0, FILE_RULES.PHOTO.most - mine.length));
      if (room.length > 0) setAdding(room);
      return { left: chosen.length - room.length };
    },
    again: () => undefined,
    drop: () => undefined,
    order: async (next) => (show(next as ListingFile[]), true),
    remove: async (file) => (show(mine.filter((f) => f.id !== file.id)), null),
    restore: async (file, at) => {
      setNow((l) => {
        if (!l || l.files.some((f) => f.id === file.id)) return l;
        const next = [...l.files];
        next.splice(at, 0, file as ListingFile);
        return { ...l, files: next };
      });
      return null;
    },
    settled: async () => true,
  };
  const sendPhotos = async (reason: string) => {
    let last: Awaited<ReturnType<typeof upload<ListingFile>>> | null = null;
    for (const file of adding ?? []) {
      last = await upload<ListingFile>(`/admin/listings/${id}/files?kind=PHOTO&reason=${encodeURIComponent(reason)}`, await smallPhoto(file), () => undefined);
      if (!last.ok) return last;
      const { data } = last;
      const put = (l: AdminListingFull | null) => (l ? { ...l, files: [...l.files, data] } : l);
      setWas(put);
      setNow(put);
      setAdding((all) => (all ? all.slice(1) : all));
    }
    return last ?? { ok: true as const, status: 200, data: undefined };
  };

  const cards: Record<Part, ReactNode> = {
    type: <TypeCards purpose={now.purpose} types={types} value={now.typeId} role={was.owner.role} onPick={pickType} />,
    place: <PlaceStep listing={now} set={set} />,
    price: <PriceStep listing={now} set={set} />,
    details: <DetailsStep listing={now} set={set} />,
    media: <MediaBlocks list={mine as (ListingFile & { kind: 'PHOTO' })[]} files={files} blocks={[{ kind: 'PHOTO', title: t.files.photos, hints: [fill(t.files.photosHelp, { n: FILE_RULES.PHOTO.most, mb: FILE_RULES.PHOTO.bytes / 1024 / 1024 })] }]} />,
  };
  return (
    <div className={styles.wizard}>
      <section className={`${styles.form} ${styles.steps}`} aria-label={h.correct}>
        <div className={`${styles.card} ${styles.stepHead}`}>
          <h2 className={`${guide.title} ${styles.noTop}`}>{part ? t.parts[part] : h.open}</h2>
          {part ? null : <p className={guide.sub}>{h.openSub}</p>}
          <ForWho name={was.owner.fullName} />
        </div>
        {part ? (
          <>
            <StepBack key={part} onBack={() => open(null)} />
            {part === 'type' ? <div className={`${styles.card} ${styles.stepHead}`}>{cards.type}</div> : cards[part]}
          </>
        ) : (
          <>
            <div className={`${styles.card} ${styles.stepHead}`}>
              <PartsList listing={now} was={was} onGo={(step) => open(step as Part)} />
            </div>
            <DescriptionCard listing={now} set={set} />
          </>
        )}
        <div className={`${styles.card} ${styles.foot}`}>
          {wrong ? <OneLine className={styles.leftLine}>{wrong}</OneLine> : null}
          <div className={styles.footButtons}>
            {part ? (
              <Button className={guide.next} disabled={wrong !== null} onClick={() => open(null)}>
                {h.done}
              </Button>
            ) : (
              <Button className={guide.next} disabled={!changed || wrong !== null} onClick={() => setSaving(true)}>
                {h.save}
              </Button>
            )}
          </div>
        </div>
      </section>
      <aside className={styles.aside}>
        <Preview listing={now} />
      </aside>
      {saving ? (
        <ReasonDialog
          title={h.saveTitle}
          sub={h.saveSub}
          button={h.save}
          send={(reason) => api(`/admin/listings/${id}/correct`, { method: 'POST', body: { answers, ...(photos && { photos }), reason } })}
          onClose={() => setSaving(false)}
          onDone={async () => {
            toast(h.saved);
            await endUnfinished();
            router.replace(page);
          }}
        />
      ) : null}
      {adding ? (
        <ReasonDialog<unknown>
          title={adding.length === 1 ? h.photoTitle : fill(h.photosTitle, { n: adding.length })}
          sub={h.photosSub}
          button={h.add}
          send={sendPhotos}
          onClose={() => setAdding(null)}
          onDone={() => {
            setAdding(null);
            toast(h.photosAdded);
          }}
        />
      ) : null}
    </div>
  );
}
