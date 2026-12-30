'use client';

import { NETWORK_ACCESS, type NetworkAccess } from '@aangan/validation';
import { useRouter } from 'next/navigation';
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { Button } from '../../../components/Button';
import { LoadFailed } from '../../../components/LoadFailed';
import { OneLine } from '../../../components/OneLine';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { endUnfinished, useUnfinished } from '../../../lib/unfinished';
import agreement from '../_agreement/Agreement.module.css';
import type { Ticks } from '../_agreement/agreement-types';
import { PropertyLine } from '../_agreement/GiveToBroker';
import { SureCard } from '../_agreement/SureCard';
import { type Draft, firstTerms, TermsForm, termsFrom } from '../_agreement/TermsForm';
import { ToBroker } from '../_agreement/ToBroker';
import enquiry from '../_enquiry/Enquiry.module.css';
import { useMember } from '../member-context';
import { PanelSection } from '../PanelPages';
import { Ask } from '../_property/Ask';
import { Pick } from '../_property/fields';
import property from '../_property/Property.module.css';
import { type ListingFull, titleOf, wordsFor } from '../_property/property-types';
import type { OwnDone } from './own-types';
import { useOwnToast } from './PlaceCard';

/** The first of those that are chosen, and how many more. Its page is where one goes after; of several the list. */
function Chosen({ ids, children }: { ids: string[]; children: (first: ListingFull, which: ReactNode) => ReactNode }) {
  const { messages, locale } = usePreferences();
  const router = useRouter();
  const [first, setFirst] = useState<ListingFull | null>(null);
  const [failed, setFailed] = useState(false);
  const [id] = ids;
  const load = useCallback(async () => {
    if (!id) return router.replace('/app/listings');
    const res = await api<ListingFull>(`/my-listings/${id}`);
    if (!res.ok && res.status !== 0 && res.status < 500) return router.replace('/app/listings');
    setFailed(!res.ok);
    if (res.ok) setFirst(res.data);
  }, [id, router]);
  useEffect(() => void load(), [load]);
  if (!first) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={4} label={messages.common.loading} />;
  return children(
    first,
    <section className={`${property.card} ${enquiry.line}`} aria-label={messages.agreement.glimpse}>
      <PropertyLine listing={{ ...first, cover: first.files.find((f) => f.kind === 'PHOTO')?.small ?? null }} title={`${titleOf(first, wordsFor(messages.property, first), locale)}${ids.length > 1 ? ` ${fill(messages.own.more, { n: ids.length - 1 })}` : ''}`} />
    </section>,
  );
}
/** Sends, says what was done, and goes to the page of the one, or to the list. */
function useOwnSend(act: 'network' | 'give', ids: string[]) {
  const router = useRouter();
  const say = useOwnToast();
  const after = ids.length === 1 ? `/app/listings/${ids[0]}` : '/app/listings';
  return {
    leave: () => router.replace(after),
    send: async (body: object) => {
      const res = await api<OwnDone>(`/own/${act}`, { method: 'POST', body: { ids, ...body } });
      // Nothing was done: the card stays open and says it.
      if (res.ok && say(act, res.data)) return { ok: false as const, status: 409, error: { code: 'NOT_NOW', message: '' } };
      return res;
    },
  };
}

/** Into the Broker Network with one commission (V4 point 9): out of "Saved", or those that are up. */
export function ToNetwork({ ids }: { ids: string[] }) {
  return useMember().house ? <Chosen ids={ids}>{(first, which) => <NetworkForm ids={ids} first={first} which={which} />}</Chosen> : <PanelSection section="listings" />;
}
function NetworkForm({ ids, first, which }: { ids: string[]; first: ListingFull; which: ReactNode }) {
  const { network: t, agreement: words, own } = usePreferences().messages;
  const { send, leave } = useOwnSend('network', ids);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [access, setAccess] = useState<NetworkAccess>('ASK');
  // What is on the website stays there, unless he says so.
  const [website, setWebsite] = useState(first.status !== 'DRAFT' && !first.offWebsite);
  const [sure, setSure] = useState(false);
  useUnfinished(draft !== null && !sure, 'page');
  const { purpose } = first;
  const value = draft ?? firstTerms('NETWORK', purpose, first.price);
  const terms = termsFrom(value, 'NETWORK', purpose);
  const go = async (ticks: Ticks): Promise<string | null> => {
    const res = await send({ terms, access, website, ticks });
    if (!res.ok) return res.error.code ?? 'FAIL';
    await endUnfinished();
    leave();
    return null;
  };
  return (
    <div className={agreement.form}>
      <div className={agreement.first}>
        {which}
        <p className={enquiry.quiet}>{words.b2b.hidden}</p>
        <Ask title={t.form.who} star>
          <Pick bare label={t.form.who} options={NETWORK_ACCESS.map((a) => ({ value: a, label: t.access[a] }))} value={access} onChange={(next) => next && setAccess(next)} />
          <p className={property.hint}>{t.form.help[access]}</p>
        </Ask>
        <Ask title={t.form.where} star>
          <Pick
            bare
            label={t.form.where}
            options={[
              { value: true, label: t.form.both },
              { value: false, label: t.form.only },
            ]}
            value={website}
            onChange={(next) => next !== null && setWebsite(next)}
          />
          <p className={property.hint}>{t.form.whereHelp[website ? 'both' : 'only']}</p>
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
      {sure && terms ? <SureCard title={t.form.sure} sub={[ids.length > 1 ? fill(own.chosen, { n: ids.length }) : null, t.access[access], website ? t.form.both : t.form.only].filter(Boolean).join('. ')} terms={terms} kind="NETWORK" boxes={[words.sure.read, words.sure.money]} button={t.putOne} send={go} onClose={() => setSure(false)} /> : null}
    </div>
  );
}

/** To one broker: every property gets its own agreement, with the same words (V4 point 9). */
export function ToOneBroker({ ids }: { ids: string[] }) {
  return useMember().house ? <Chosen ids={ids}>{(first, which) => <BrokerForm ids={ids} first={first} which={which} />}</Chosen> : <PanelSection section="listings" />;
}
function BrokerForm({ ids, first, which }: { ids: string[]; first: ListingFull; which: ReactNode }) {
  const t = usePreferences().messages.agreement;
  const { send, leave } = useOwnSend('give', ids);
  return (
    <ToBroker
      kind="BROKER_BROKER"
      purpose={first.purpose}
      price={first.price}
      which={which}
      quiet={t.b2b.hidden}
      list={`/brokers?listingId=${first.id}&`}
      send={async (given) => {
        const res = await send(given);
        return res.ok ? { ...res, data: { id: '' } } : res;
      }}
      finish={leave}
    />
  );
}
