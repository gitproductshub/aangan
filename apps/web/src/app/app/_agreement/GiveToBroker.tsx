'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { type BrokerCard, BrokerFace } from '../../../components/broker/BrokerFace';
import { brokerFacts } from '../../../components/broker/broker-text';
import { Button } from '../../../components/Button';
import { Badge } from '../../../components/Chip';
import { EmptyState } from '../../../components/EmptyState';
import { Icon, ICON } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { OptionGroup } from '../../../components/OptionGroup';
import { OneLine } from '../../../components/OneLine';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { TextField } from '../../../components/TextField';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { dateText } from '../../../lib/date';
import { endUnfinished, useUnfinished } from '../../../lib/unfinished';
import { Nothing } from '../_admin/ControlTable';
import { useRefresh } from '../_admin/useRefresh';
import { useMember } from '../member-context';
import enquiry from '../_enquiry/Enquiry.module.css';
import find from '../_find/Find.module.css';
import { Picture } from '../_property/Preview';
import property from '../_property/Property.module.css';
import { type ListingFull, type ListingLine, nameIn, type Names, placeOf, priceOf, titleOf, wordsFor } from '../_property/property-types';
import styles from './Agreement.module.css';
import type { AgreementKind, Ticks } from './agreement-types';
import { PAPER } from './AgreementsScreen';
import { SureCard } from './SureCard';
import { type Draft, firstTerms, TermsForm, termsFrom } from './TermsForm';

/** "482 913": read aloud on the phone. */
export const idText = (code: number): string => String(code).replace(/^(\d{3})/, '$1 ');
/** Answer of GET /brokers (apps/api/src/agreements/brokers.service.ts). */
interface Broker extends BrokerCard {
  pick: string;
  verified: boolean;
  since: string;
  /** Only a broker is told these two: the ID of the other one, and that it stands with him already. */
  code?: number | null;
  asked?: boolean;
}
interface BrokerPage {
  items: Broker[];
  more: boolean;
  /** The area of the property, when it is one of the list. */
  area: Names | null;
  seed: number;
}

/** "Broker se becho" from Home: which of the properties that are live? */
export function ChooseProperty() {
  const { messages, locale } = usePreferences();
  const { b2b, pick: t } = messages.agreement;
  const broker = useMember().role === 'BROKER';
  const [items, setItems] = useState<ListingLine[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    const res = await api<{ items: ListingLine[] }>('/my-listings?status=LIVE&limit=50');
    setFailed(!res.ok);
    if (res.ok) setItems(res.data.items);
  }, []);
  useRefresh(load);
  if (!items) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={3} label={messages.common.loading} />;
  if (items.length === 0)
    return (
      <EmptyState
        title={t.none}
        sub={broker ? b2b.noneSub : t.noneSub}
        action={
          <Link href="/app/listings/add" className={find.goFind}>
            {messages.property.add}
          </Link>
        }
      />
    );
  return (
    <section className={property.card} aria-label={t.title}>
      <div className={styles.head}>
        <h2 className={property.partTitle}>{t.title}</h2>
        <p className={styles.small}>{broker ? b2b.whichSub : t.sub}</p>
      </div>
      <ul className={styles.list}>
        {items.map((l) => (
          <li key={l.id}>
            <Link href={`/app/with-broker/${l.id}`} className={enquiry.line}>
              <PropertyLine listing={l} title={titleOf(l, wordsFor(messages.property, l), locale)} />
              <Icon path={ICON.chevronRight} size={18} className={enquiry.go} />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
export function PropertyLine({ listing: l, title }: { listing: ListingLine; title: string }) {
  const { messages, locale } = usePreferences();
  return (
    <>
      <span className={enquiry.shot}>
        <Picture listing={l} />
      </span>
      <span className={enquiry.lineText}>
        <b>{title}</b>
        <span className={enquiry.lineSub}>{placeOf(l, locale)}</span>
        <span className={enquiry.price}>{priceOf(l, messages)}</span>
      </span>
    </>
  );
}

/** One property: first a broker, then the terms, then the last look (V3-5, V4-3, V4-8). Nothing is shared before the broker says yes. */
export function GiveToBroker({ id }: { id: string }) {
  const { messages, locale } = usePreferences();
  const t = messages.agreement;
  const router = useRouter();
  const toast = useToast();
  /** A broker gives it to as many brokers as he likes; an owner to one. */
  const kind: AgreementKind = useMember().role === 'BROKER' ? 'BROKER_BROKER' : 'OWNER_BROKER';
  const brokers = kind === 'BROKER_BROKER';
  const [listing, setListing] = useState<ListingFull | null>(null);
  const [failed, setFailed] = useState(false);
  const [broker, setBroker] = useState<Broker | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [sure, setSure] = useState(false);
  const load = useCallback(async () => {
    const [res, now] = await Promise.all([api<ListingFull>(`/my-listings/${id}`), brokers ? null : api<{ agreement: { id: string } | null }>(`/my-listings/${id}/broker`)]);
    // Given already: that agreement is what he looks for.
    if (now?.ok && now.data.agreement) return router.replace(`/app/agreements/${now.data.agreement.id}`);
    if ((!res.ok && res.status !== 0 && res.status < 500) || (res.ok && res.data.status !== 'LIVE')) return router.replace('/app/with-broker');
    setFailed(!res.ok);
    if (res.ok) setListing(res.data);
  }, [id, router, brokers]);
  useEffect(() => void load(), [load]);
  useUnfinished(broker !== null && !sure, 'page');
  if (!listing) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={4} label={messages.common.loading} />;

  const { purpose } = listing;
  const value = draft ?? firstTerms(kind, purpose, listing.price);
  const terms = termsFrom(value, kind, purpose);
  const which = (
    <section className={`${property.card} ${enquiry.line}`} aria-label={t.glimpse}>
      <PropertyLine listing={{ ...listing, cover: listing.files.find((f) => f.kind === 'PHOTO')?.small ?? null }} title={titleOf(listing, wordsFor(messages.property, listing), locale)} />
    </section>
  );
  if (!broker) {
    return (
      <div className={styles.form}>
        <Brokers listingId={id} which={which} onPick={setBroker} />
      </div>
    );
  }
  const send = async (ticks: Ticks): Promise<string | null> => {
    const res = await api<{ id: string }>('/agreements', { method: 'POST', body: { listingId: id, pick: broker.pick, terms, ticks } });
    if (!res.ok) return res.error.code ?? 'FAIL';
    toast(t.done.sent);
    await endUnfinished();
    router.replace(`/app/agreements/${res.data.id}`);
    return null;
  };
  return (
    <div className={styles.form}>
      <div className={styles.first}>
        <section className={`${property.card} ${styles.brokerRow}`} aria-label={t.pick.chosen}>
          <BrokerFace name={broker.name} photo={broker.photo} />
          <div>
            <span className={styles.small}>{t.pick.chosen}</span>
            <b>{broker.name}</b>
          </div>
          <button type="button" className={styles.choose} onClick={() => setBroker(null)}>
            {t.pick.other}
          </button>
        </section>
        {which}
        <p className={enquiry.quiet}>{brokers ? t.b2b.hidden : t.glimpseSub}</p>
      </div>
      <div className={styles.second}>
        <TermsForm kind={kind} purpose={purpose} value={value} onChange={setDraft} />
        <section className={`${property.card} ${styles.foot}`}>
          {terms ? null : (
            <OneLine className={property.leftLine} role="status">
              {value.words.trim() && value.fee !== null ? t.form.wordsWrong : brokers ? t.b2b.missing : t.form.missing}
            </OneLine>
          )}
          <Button fullWidth disabled={!terms} onClick={() => setSure(true)}>
            {t.form.next}
          </Button>
        </section>
      </div>
      {sure && terms ? <SureCard title={t.sure.send} sub={broker.name} terms={terms} kind={kind} boxes={[t.sure.read, t.sure.money]} button={t.sure.go} send={send} onClose={() => setSure(false)} /> : null}
    </div>
  );
}

/** Ten brokers of the city in another order every time, then "Show more"; or any broker by name. */
function Brokers({ listingId, which, onPick }: { listingId: string; which: ReactNode; onPick: (broker: Broker) => void }) {
  const { messages, locale } = usePreferences();
  const { b2b, pick: t } = messages.agreement;
  const broker = useMember().role === 'BROKER';
  const [near, setNear] = useState(false);
  const [text, setText] = useState('');
  const [shown, setShown] = useState<(BrokerPage & { page: number }) | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const q = text.trim();
  const asked = q.length >= 2 ? q : '';
  const latest = useRef(0);
  const load = useCallback(
    async (next: { page: number; seed: number; before: Broker[] } | null) => {
      const mine = ++latest.current;
      setBusy(true);
      const res = await api<BrokerPage>(`/brokers?${new URLSearchParams({ listingId, ...(asked ? { q: asked } : near && { area: '1' }), ...(next && { page: String(next.page), seed: String(next.seed) }) })}`);
      // A slower, older answer (typed on meanwhile) never replaces a newer one.
      if (mine !== latest.current) return;
      setBusy(false);
      setFailed(!res.ok);
      if (res.ok) setShown({ ...res.data, page: next?.page ?? 0, items: [...(next?.before ?? []), ...res.data.items] });
    },
    [listingId, asked, near],
  );
  useEffect(() => {
    const timer = window.setTimeout(() => void load(null), asked ? 300 : 0);
    return () => window.clearTimeout(timer);
  }, [load, asked]);
  return (
    <>
      <div className={styles.first}>
        {which}
        <section className={`${property.card} ${property.part}`}>
          <h2 className={property.partTitle}>{t.brokers}</h2>
          <p className={property.nowText}>{broker ? b2b.brokersSub : t.brokersSub}</p>
          <div className={styles.search}>
            {shown?.area ? (
              <div className={styles.where}>
                <OptionGroup
                  look="tabs"
                  label={t.brokers}
                  options={[
                    { value: 'city', label: t.whole },
                    { value: 'area', label: t.only },
                  ]}
                  value={near && !asked ? 'area' : 'city'}
                  onChange={(value) => {
                    setText('');
                    setNear(value === 'area');
                  }}
                />
                {near && !asked ? <p className={styles.small}>{fill(t.onlySub, { a: nameIn(shown.area, locale) })}</p> : null}
              </div>
            ) : null}
            <TextField label={broker ? b2b.search : t.search} type="search" value={text} maxLength={60} autoComplete="off" onChange={(e) => setText(e.target.value)} />
          </div>
        </section>
      </div>
      <section className={property.card} aria-label={t.brokers}>
        {!shown ? (
          failed ? (
            <LoadFailed onRetry={() => void load(null)} />
          ) : (
            <SkeletonList rows={4} label={messages.common.loading} />
          )
        ) : shown.items.length === 0 ? (
          <Nothing icon={PAPER} title={near && !asked ? t.noneHere : t.noBroker} sub={asked ? undefined : near ? t.noneHereSub : broker ? undefined : t.noBrokerSub} />
        ) : (
          <ul className={styles.list} aria-busy={busy}>
            {shown.items.map((b) => (
              <li key={b.pick} className={styles.brokerRow}>
                <BrokerFace name={b.name} photo={b.photo} />
                <div>
                  <b>{b.name}</b>
                  <span className={styles.small}>{[b.office, b.city].filter(Boolean).join('  ·  ')}</span>
                  <span className={styles.small}>{brokerFacts(b, messages.site.brokers) || fill(t.since, { d: dateText(b.since) })}</span>
                  {b.code ? <span className={styles.small}>{fill(b2b.id, { n: idText(b.code) })}</span> : null}
                  {b.verified ? <Badge tone="verified">{t.checked}</Badge> : null}
                </div>
                <button type="button" className={styles.choose} aria-label={`${b.asked ? b2b.asked : t.choose}: ${b.name}`} disabled={b.asked} onClick={() => onPick(b)}>
                  {b.asked ? b2b.asked : t.choose}
                </button>
              </li>
            ))}
          </ul>
        )}
        {shown?.more ? (
          <div className={styles.more}>
            <Button fullWidth variant="secondary" disabled={busy} aria-busy={busy} onClick={() => void load({ page: shown.page + 1, seed: shown.seed, before: shown.items })}>
              {t.more}
            </Button>
          </div>
        ) : null}
      </section>
    </>
  );
}
