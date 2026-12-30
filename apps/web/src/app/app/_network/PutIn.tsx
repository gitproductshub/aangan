'use client';

import { NETWORK_ACCESS, type NetworkAccess } from '@aangan/validation';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Button } from '../../../components/Button';
import { EmptyState } from '../../../components/EmptyState';
import { Icon, ICON } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { OneLine } from '../../../components/OneLine';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { useToast } from '../../../components/Toast';
import { api } from '../../../lib/api';
import { endUnfinished, useUnfinished } from '../../../lib/unfinished';
import { useRefresh } from '../_admin/useRefresh';
import agreement from '../_agreement/Agreement.module.css';
import type { Ticks } from '../_agreement/agreement-types';
import { PropertyLine } from '../_agreement/GiveToBroker';
import { KindOff, useKindOff } from '../_agreement/KindOff';
import { SureCard } from '../_agreement/SureCard';
import { type Draft, firstTerms, TermsForm, termsFrom } from '../_agreement/TermsForm';
import enquiry from '../_enquiry/Enquiry.module.css';
import find from '../_find/Find.module.css';
import { Ask } from '../_property/Ask';
import { Pick } from '../_property/fields';
import property from '../_property/Property.module.css';
import { type ListingFull, type ListingLine, titleOf, wordsFor } from '../_property/property-types';
import type { Doors, MyNetworkLine } from './network-types';

/** "Put property in": which one? Those that stand in the network already are left out. */
export function PutWhich() {
  const { messages, locale } = usePreferences();
  const t = messages.network;
  const off = useKindOff('NETWORK');
  const [items, setItems] = useState<ListingLine[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    const [live, waiting, mine] = await Promise.all([api<{ items: ListingLine[] }>('/my-listings?status=LIVE&limit=50'), api<{ items: ListingLine[] }>('/my-listings?status=WAITING&limit=50'), api<{ items: MyNetworkLine[] }>('/network/mine?limit=50')]);
    const ok = live.ok && waiting.ok && mine.ok;
    setFailed(!ok);
    if (ok) setItems([...live.data.items, ...waiting.data.items].filter((l) => !mine.data.items.some((n) => n.listing.id === l.id)));
  }, []);
  useRefresh(load);
  if (off) return <KindOff />;
  if (!items) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={3} label={messages.common.loading} />;
  if (items.length === 0)
    return (
      <EmptyState
        title={t.noOwn}
        sub={t.noOwnSub}
        action={
          <Link href="/app/listings/add" className={find.goFind}>
            {messages.property.add}
          </Link>
        }
      />
    );
  return (
    <section className={property.card} aria-label={t.whichTitle}>
      <div className={agreement.head}>
        <h2 className={property.partTitle}>{t.whichTitle}</h2>
        <p className={agreement.small}>{t.whichSub}</p>
      </div>
      <ul className={agreement.list}>
        {items.map((l) => (
          <li key={l.id}>
            <Link href={`/app/network/put/${l.id}`} className={enquiry.line}>
              <PropertyLine listing={l} title={titleOf(l, wordsFor(messages.property, l), locale)} />
              <Icon path={ICON.chevronRight} size={18} className={enquiry.go} />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** One property into the network: what the other broker gets, who gets it, on the website too; then the last look (V3-9 "fixed when it is put in"). */
export function PutIn({ id }: { id: string }) {
  const { messages, locale } = usePreferences();
  const { network: t, agreement: words } = messages;
  const router = useRouter();
  const toast = useToast();
  const page = `/app/listings/${id}`;
  const off = useKindOff('NETWORK');
  const [listing, setListing] = useState<ListingFull | null>(null);
  const [failed, setFailed] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [access, setAccess] = useState<NetworkAccess | null>(null);
  const [website, setWebsite] = useState<boolean | null>(null);
  const [sure, setSure] = useState(false);
  const load = useCallback(async () => {
    const [res, doors] = await Promise.all([api<ListingFull>(`/my-listings/${id}`), api<Doors>(`/my-listings/${id}/doors`)]);
    if (!res.ok && res.status !== 0 && res.status < 500) return router.replace('/app/network/put');
    // It stands there already, or can not stand there now: its own page says how it is.
    if ((doors.ok && doors.data.offer) || (res.ok && !['LIVE', 'WAITING'].includes(res.data.status))) return router.replace(page);
    setFailed(!res.ok || !doors.ok);
    if (res.ok) setListing(res.data);
  }, [id, page, router]);
  useEffect(() => void load(), [load]);
  useUnfinished((draft !== null || access !== null || website !== null) && !sure, 'page');
  if (off) return <KindOff />;
  if (!listing) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={4} label={messages.common.loading} />;

  const { purpose } = listing;
  const value = draft ?? firstTerms('NETWORK', purpose, listing.price);
  const terms = termsFrom(value, 'NETWORK', purpose);
  const who = access ?? 'ASK';
  const both = website ?? !listing.offWebsite;
  const send = async (ticks: Ticks): Promise<string | null> => {
    const res = await api(`/my-listings/${id}/network`, { method: 'POST', body: { terms, access: who, website: both, ticks } });
    if (!res.ok) return res.error.code ?? 'FAIL';
    toast(t.done.in);
    await endUnfinished();
    router.replace(page);
    return null;
  };
  return (
    <div className={agreement.form}>
      <div className={agreement.first}>
        <section className={`${property.card} ${enquiry.line}`} aria-label={words.glimpse}>
          <PropertyLine listing={{ ...listing, cover: listing.files.find((f) => f.kind === 'PHOTO')?.small ?? null }} title={titleOf(listing, wordsFor(messages.property, listing), locale)} />
        </section>
        <p className={enquiry.quiet}>{words.b2b.hidden}</p>
        <Ask title={t.form.who} star>
          <Pick bare label={t.form.who} options={NETWORK_ACCESS.map((a) => ({ value: a, label: t.access[a] }))} value={who} onChange={(next) => next && setAccess(next)} />
          <p className={property.hint}>{t.form.help[who]}</p>
        </Ask>
        <Ask title={t.form.where} star>
          <Pick
            bare
            label={t.form.where}
            options={[
              { value: true, label: t.form.both },
              { value: false, label: t.form.only },
            ]}
            value={both}
            onChange={(next) => next !== null && setWebsite(next)}
          />
          <p className={property.hint}>{t.form.whereHelp[both ? 'both' : 'only']}</p>
        </Ask>
      </div>
      <div className={agreement.second}>
        <TermsForm kind="NETWORK" purpose={purpose} value={value} onChange={setDraft} />
        <section className={`${property.card} ${agreement.foot}`}>
          <p className={property.hint}>{t.form.fixed}</p>
          {terms ? null : (
            <OneLine className={property.leftLine} role="status">
              {value.words.trim() && value.fee !== null ? words.form.wordsWrong : words.b2b.missing}
            </OneLine>
          )}
          <Button fullWidth disabled={!terms} onClick={() => setSure(true)}>
            {words.form.next}
          </Button>
        </section>
      </div>
      {sure && terms ? <SureCard title={t.form.sure} sub={`${t.access[who]}. ${both ? t.form.both : t.form.only}.`} terms={terms} kind="NETWORK" boxes={[words.sure.read, words.sure.money]} button={t.putOne} send={send} onClose={() => setSure(false)} /> : null}
    </div>
  );
}
