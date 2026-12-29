'use client';

import { REFUSALS } from '@aangan/validation';
import Link from 'next/link';
import { type ReactNode, useCallback, useState } from 'react';
import { Button } from '../../../components/Button';
import { Badge } from '../../../components/Chip';
import { Icon, ICON } from '../../../components/icons';
import { type ListPager, ListFooter } from '../../../components/ListFooter';
import { LoadFailed } from '../../../components/LoadFailed';
import { PropertyTile } from '../../../components/property/PropertyTile';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { dateText } from '../../../lib/date';
import { PICTURES } from '../../../lib/page-icons';
import { PhotoCard } from '../_property/PhotoCard';
import styles from './Checks.module.css';
import type { CheckNumbers, DoubleLine, PoorFile, PoorPhotos } from './check-types';
import { ControlTabs, type Empty, Nothing, TICK, useControlTable } from './ControlTable';
import { ADMIN_TONE, type AdminListingLine, areaOf, fullPrice, nameOf, stateText } from './listing-types';
import { Mark } from './ListingsScreen';
import { ReasonDialog } from './ReasonDialog';
import { SameDialog } from './SameDialog';
import { FIRST, type Place, useList } from './useList';
import { useRefresh } from './useRefresh';

type Tab = 'doubles' | 'photos';

/** What the computer found, for a person to decide (P7 "Fake aur duplicate", "Photo / video ki quality"; Phase 9.8): two beside each other, or the poor photos of one. */
export function ChecksScreen({ of, photos }: { of: string | null; photos: boolean }) {
  const t = usePreferences().messages.checks;
  const [tab, setTab] = useState<Tab>(photos ? 'photos' : 'doubles');
  const [numbers, setNumbers] = useState<CheckNumbers | null>(null);
  const load = useCallback(async () => {
    const res = await api<CheckNumbers>('/admin/checks/numbers');
    if (res.ok) setNumbers(res.data);
  }, []);
  useRefresh(load);
  const label = (one: Tab) => (numbers?.[one] ? `${t.tabs[one]} (${numbers[one]})` : t.tabs[one]);
  return (
    <div className={styles.page}>
      {of ? (
        <Link href="/app/listings/check" prefetch={false} className={styles.only} replace>
          {t.onlyOne}
          <Icon path={ICON.close} size={15} strokeWidth={2.4} />
        </Link>
      ) : (
        <div className={styles.tabs}>
          <ControlTabs label={t.show} options={(['doubles', 'photos'] as const).map((value) => ({ value, label: label(value) }))} value={tab} onChange={setTab} />
        </div>
      )}
      {tab === 'photos' && !of ? <Photos onDone={load} /> : <Doubles of={of} onDone={load} />}
    </div>
  );
}

interface Listed<T> {
  items: T[] | null;
  failed: boolean;
  load: () => unknown;
  pager: ListPager;
}
/** Cards under each other or beside each other, with the footer of every list. */
function Cards<T extends { id: string }>({ list, empty, beside, children }: { beside?: boolean; list: Listed<T>; empty: Empty; children: (row: T) => ReactNode }) {
  const { messages } = usePreferences();
  if (!list.items) return list.failed ? <LoadFailed onRetry={() => void list.load()} /> : <SkeletonList rows={3} label={messages.common.loading} />;
  if (list.items.length === 0)
    return (
      <div className={styles.card}>
        <Nothing {...empty} />
      </div>
    );
  return (
    <>
      <ul className={beside ? `${styles.cards} ${styles.beside}` : styles.cards}>
        {list.items.map((row) => (
          <li key={row.id} className={styles.card}>
            {children(row)}
          </li>
        ))}
      </ul>
      <ListFooter {...list.pager} />
    </>
  );
}

const hrefOf = (l: AdminListingLine) => `/app/listings/${l.id}`;

function Doubles({ of, onDone }: { of: string | null; onDone: () => Promise<void> }) {
  const { messages, locale } = usePreferences();
  const t = messages.checks;
  const toast = useToast();
  const wide = useControlTable();
  const [place, setPlace] = useState<Place>(FIRST);
  const [open, setOpen] = useState<{ pair: DoubleLine; step: 'other' | 'same' } | null>(null);
  const list = useList<DoubleLine>(`/admin/checks/doubles${of ? `?of=${encodeURIComponent(of)}` : ''}`, place, setPlace);
  const done = (text: string) => {
    setOpen(null);
    toast(text);
    void list.load();
    void onDone();
  };
  const none = of ? t.noPairs : t.noDoubles;
  const owner = (l: AdminListingLine) => `${l.owner.fullName}, ${messages.panel.role[l.owner.role]}`;
  return (
    <>
      <Cards list={list} empty={{ icon: TICK, good: true, title: none[0] ?? '', sub: none[1] }}>
        {(d) => (
          <div className={styles.two}>
            <div className={styles.head}>
              <div className={styles.signs}>
                {d.photos > 0 ? <Badge tone="bad">{d.photos === 1 ? t.photo : fill(t.photoN, { n: d.photos })}</Badge> : null}
                {d.signs.map((sign) => (sign === 'PHOTO' ? null : <Badge key={sign} tone="warn">{t.signs[sign]}</Badge>))}
              </div>
              <span className={styles.found}>{fill(t.foundOn, { d: dateText(d.at) })}</span>
            </div>
            <div className={styles.pair}>
              {d.pair.map((l) => {
                const state = <Badge tone={ADMIN_TONE[l.status]}>{stateText(l, messages)}</Badge>;
                const sent = l.sentAt ? fill(t.sent, { d: dateText(l.sentAt) }) : null;
                return wide ? (
                  <div key={l.id} className={styles.half}>
                    <PropertyTile line={l} href={hrefOf(l)} state={state} />
                    <p className={styles.who}>
                      <b>{owner(l)}</b>
                      {sent ? <span>{sent}</span> : null}
                    </p>
                  </div>
                ) : (
                  // A phone: two lines, so both stay on one screen.
                  <Link key={l.id} href={hrefOf(l)} prefetch={false} className={styles.line} aria-label={`${messages.admin.view}: ${nameOf(l, messages, locale)}, ${l.owner.fullName}`}>
                    <span className={styles.photo}>
                      <Mark listing={l} size={28} />
                    </span>
                    <span className={styles.text}>
                      <b>{nameOf(l, messages, locale)}</b>
                      <span className={styles.price}>{fullPrice(l, messages)}</span>
                      <span>{areaOf(l, messages, locale)}</span>
                      <span>{owner(l)}</span>
                      <span className={styles.state}>
                        {state}
                        {sent}
                      </span>
                    </span>
                    <Icon path={ICON.chevronRight} size={18} strokeWidth={2.4} />
                  </Link>
                );
              })}
            </div>
            <div className={styles.acts}>
              <Button variant="secondary" fullWidth onClick={() => setOpen({ pair: d, step: 'other' })}>
                {t.other}
              </Button>
              <Button fullWidth onClick={() => setOpen({ pair: d, step: 'same' })}>
                {t.same}
              </Button>
            </div>
          </div>
        )}
      </Cards>
      {open?.step === 'other' ? (
        <ReasonDialog
          title={t.otherAsk[0] ?? ''}
          sub={t.otherAsk[1] ?? ''}
          button={t.other}
          noReason
          send={() => api(`/admin/checks/doubles/${open.pair.id}/different`, { method: 'POST', body: {} })}
          onClose={() => setOpen(null)}
          onDone={() => done(t.done.other)}
        />
      ) : null}
      {open?.step === 'same' ? <SameDialog double={open.pair} onClose={() => setOpen(null)} onDone={done} /> : null}
    </>
  );
}

/** Reasons for a photo: the ready words to an owner that are about photos. */
const PHOTO_WHY = [1, 4];

function Photos({ onDone }: { onDone: () => Promise<void> }) {
  const { messages, locale } = usePreferences();
  const t = messages.checks;
  const toast = useToast();
  const [place, setPlace] = useState<Place>(FIRST);
  const [shown, setShown] = useState<{ row: PoorPhotos; at: number } | null>(null);
  const [out, setOut] = useState<{ row: PoorPhotos; file: PoorFile } | null>(null);
  const [fine, setFine] = useState<PoorPhotos | null>(null);
  const list = useList<PoorPhotos>('/admin/checks/photos', place, setPlace);
  const close = useCallback(() => setShown(null), []);
  const done = (text: string) => {
    setOut(null);
    setFine(null);
    toast(text);
    void list.load();
    void onDone();
  };
  const hints = (f: PoorFile) => f.hints.map((h) => t.poor[h]).join(', ');
  const pictures = (row: PoorPhotos) => row.files.filter((f) => f.kind === 'PHOTO');
  const looked = shown ? pictures(shown.row)[shown.at] : undefined;
  const takeOut = (row: PoorPhotos, file: PoorFile) => {
    setShown(null);
    setOut({ row, file });
  };
  return (
    <>
      <Cards list={list} empty={{ icon: TICK, good: true, title: t.noPhotos[0] ?? '', sub: t.noPhotos[1] }} beside>
        {(row) => {
          const l = row.listing;
          return (
            <>
              <Link href={hrefOf(l)} prefetch={false} className={styles.of} aria-label={`${messages.admin.view}: ${nameOf(l, messages, locale)}, ${l.owner.fullName}`}>
                <span className={styles.text}>
                  <b>{nameOf(l, messages, locale)}</b>
                  <span>{areaOf(l, messages, locale)}</span>
                  <span>{`${l.owner.fullName}, ${messages.panel.role[l.owner.role]}`}</span>
                </span>
                <Badge tone={ADMIN_TONE[l.status]}>{stateText(l, messages)}</Badge>
                <Icon path={ICON.chevronRight} size={18} strokeWidth={2.4} />
              </Link>
              <ul className={styles.poor}>
                {row.files.map((f) =>
                  f.kind === 'PHOTO' ? (
                    <li key={f.id}>
                      <button type="button" className={styles.shot} aria-label={`${messages.admin.view}: ${hints(f)}`} onClick={() => setShown({ row, at: pictures(row).indexOf(f) })}>
                        <img src={f.small ?? f.url} alt="" loading="lazy" />
                        <span>{hints(f)}</span>
                      </button>
                    </li>
                  ) : (
                    <li key={f.id} className={styles.film}>
                      <video src={f.url} controls playsInline preload="metadata" aria-label={t.video} />
                      <div>
                        <span>{hints(f)}</span>
                        <button type="button" className={styles.out} onClick={() => takeOut(row, f)}>
                          {t.out}
                        </button>
                      </div>
                    </li>
                  ),
                )}
              </ul>
              <div className={styles.acts}>
                <Button variant="secondary" fullWidth onClick={() => setFine(row)}>
                  {t.fine}
                </Button>
              </div>
            </>
          );
        }}
      </Cards>
      {shown && looked ? (
        <PhotoCard photos={pictures(shown.row)} at={shown.at} onAt={(at) => setShown({ ...shown, at })} onClose={close} zoom={{ more: messages.site.one.zoomIn, less: messages.site.one.zoomOut }}>
          <div className={styles.under}>
            <Badge tone="warn">{hints(looked)}</Badge>
            <Button variant="secondary" onClick={() => takeOut(shown.row, looked)}>
              {t.out}
            </Button>
          </div>
        </PhotoCard>
      ) : null}
      {out ? (
        <ReasonDialog
          title={t.outAsk[0] ?? ''}
          sub={`${nameOf(out.row.listing, messages, locale)}, ${out.row.listing.owner.fullName}. ${t.outAsk[1] ?? ''}`}
          button={t.out}
          danger
          ready={PHOTO_WHY.flatMap((i) => REFUSALS[i]?.[locale] ?? [])}
          send={(reason) => api(`/admin/checks/photos/${out.row.id}/files/${out.file.id}/remove`, { method: 'POST', body: { reason } })}
          onClose={() => setOut(null)}
          onDone={() => done(t.done.out)}
        />
      ) : null}
      {fine ? (
        <ReasonDialog
          title={t.fineAsk[0] ?? ''}
          sub={t.fineAsk[1] ?? ''}
          button={t.fine}
          noReason
          send={() => api(`/admin/checks/photos/${fine.id}/fine`, { method: 'POST', body: {} })}
          onClose={() => setFine(null)}
          onDone={() => done(t.done.fine)}
        />
      ) : null}
    </>
  );
}

/** Beside a property (its page): it looks like another one, here is where to compare. */
export function LikeCard({ id }: { id: string }) {
  const { messages, locale } = usePreferences();
  const t = messages.checks;
  const [pairs, setPairs] = useState<DoubleLine[]>([]);
  const load = useCallback(async () => {
    const res = await api<{ items: DoubleLine[] }>(`/admin/checks/doubles?of=${id}&limit=10`);
    if (res.ok) setPairs(res.data.items);
  }, [id]);
  useRefresh(load);
  if (pairs.length === 0) return null;
  return (
    <section className={`${styles.card} ${styles.like}`} aria-label={t.like}>
      <h3>
        <Icon path={PICTURES} size={19} strokeWidth={2} />
        {t.like}
      </h3>
      <ul>
        {pairs.map((d) => {
          const other = d.pair[0].id === id ? d.pair[1] : d.pair[0];
          return (
            <li key={d.id}>
              <b>{nameOf(other, messages, locale)}</b>
              <span>{`${areaOf(other, messages, locale)} · ${other.owner.fullName}`}</span>
            </li>
          );
        })}
      </ul>
      <Link href={`/app/listings/check?of=${id}`} prefetch={false} className={styles.compare}>
        {t.compare}
        <Icon path={ICON.chevronRight} size={16} strokeWidth={2.4} />
      </Link>
    </section>
  );
}
