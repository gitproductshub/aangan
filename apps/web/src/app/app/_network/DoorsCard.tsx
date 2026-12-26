'use client';

import { NETWORK_ACCESS, type NetworkAccess } from '@aangan/validation';
import Link from 'next/link';
import { useCallback, useState } from 'react';
import { Button } from '../../../components/Button';
import { usePreferences } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import { api } from '../../../lib/api';
import { DialogFrame } from '../_admin/DialogFrame';
import { useRefresh } from '../_admin/useRefresh';
import agreement from '../_agreement/Agreement.module.css';
import { agreementWrong, feeText } from '../_agreement/agreement-types';
import { AskCard } from '../_property/AskCard';
import { Pick } from '../_property/fields';
import property from '../_property/Property.module.css';
import type { ListingFull } from '../_property/property-types';
import styles from './Network.module.css';
import { type Doors, takenText } from './network-types';

/** On the page of a broker's own property: the two doors of V3-3, each with one tap (P4 "one tap: private -> public or network"). */
export function DoorsCard({ listing, onChange }: { listing: ListingFull; onChange: () => Promise<void> }) {
  const { messages } = usePreferences();
  const { network: t, agreement: words } = messages;
  const d = t.doors;
  const toast = useToast();
  const [doors, setDoors] = useState<Doors | null>(null);
  const [asking, setAsking] = useState<'off' | 'out' | 'who' | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const res = await api<Doors>(`/my-listings/${listing.id}/doors`);
    if (res.ok) setDoors(res.data);
  }, [listing.id]);
  useRefresh(load);
  if (!doors || !['WAITING', 'LIVE', 'HIDDEN'].includes(listing.status)) return null;
  const { website, offer } = doors;
  const act = async (what: string, body: object, done: string): Promise<string | null> => {
    const res = await api(`/my-listings/${listing.id}/${what}`, { method: 'POST', body });
    void load();
    void onChange();
    if (!res.ok) return agreementWrong(res.error.code, words.wrong);
    toast(done);
    setAsking(null);
    return null;
  };
  const putOn = async () => {
    setBusy(true);
    await act('website', { on: true }, messages.settings.saved);
    setBusy(false);
  };
  return (
    <section className={`${property.card} ${property.part}`} aria-label={d.title}>
      <h3 className={property.partTitle}>{d.title}</h3>
      {listing.status === 'WAITING' ? <p className={property.nowText}>{d.waits}</p> : null}
      <ul className={styles.doors}>
        <li data-on={website}>
          <div>
            <b>{d.website}</b>
            <span>{website ? d.on : d.off}</span>
          </div>
          <button type="button" className={agreement.choose} aria-label={`${website ? d.takeOff : d.putOn}: ${d.website}`} disabled={busy} onClick={() => (website ? setAsking('off') : void putOn())}>
            {website ? d.takeOff : d.putOn}
          </button>
        </li>
        <li data-on={offer !== null}>
          <div>
            <b>{t.title}</b>
            <span>{offer ? [t.access[offer.access], takenText(offer.taken, t)].filter(Boolean).join('  ·  ') : d.out}</span>
            {offer ? <span>{feeText(offer.terms, 'NETWORK', words)}</span> : null}
          </div>
          {offer ? (
            <button type="button" className={agreement.choose} aria-label={`${d.takeOut}: ${t.title}`} onClick={() => setAsking('out')}>
              {d.takeOut}
            </button>
          ) : listing.status === 'HIDDEN' ? null : (
            <Link href={`/app/network/put/${listing.id}`} className={`${agreement.choose} ${styles.go}`} aria-label={`${t.putOne}: ${t.title}`}>
              {t.putOne}
            </Link>
          )}
          {offer ? (
            <button type="button" className={styles.change} onClick={() => setAsking('who')}>
              {d.change}
            </button>
          ) : null}
        </li>
      </ul>
      {asking === 'off' ? <AskCard title={d.offAsk[0] ?? ''} sub={d.offAsk[1] ?? ''} button={d.takeOff} yes={() => act('website', { on: false }, messages.settings.saved)} onClose={() => setAsking(null)} /> : null}
      {asking === 'out' ? <AskCard title={d.outAsk[0] ?? ''} sub={d.outAsk[1] ?? ''} button={d.takeOut} yes={() => act('network/out', {}, t.done.out)} onClose={() => setAsking(null)} /> : null}
      {asking === 'who' && offer ? <WhoCard now={offer.access} save={(access) => act('network/access', { access }, messages.settings.saved)} onClose={() => setAsking(null)} /> : null}
    </section>
  );
}

/** Who gets it can change at any time; the terms can not. */
function WhoCard({ now, save, onClose }: { now: NetworkAccess; save: (access: NetworkAccess) => Promise<string | null>; onClose: () => void }) {
  const { messages } = usePreferences();
  const t = messages.network;
  const [access, setAccess] = useState(now);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const go = async () => {
    setBusy(true);
    const wrong = await save(access);
    if (wrong === null) return;
    setBusy(false);
    setError(wrong);
  };
  return (
    <DialogFrame title={t.form.who} busy={busy} error={error} onClose={onClose}>
      <Pick bare label={t.form.who} options={NETWORK_ACCESS.map((a) => ({ value: a, label: t.access[a] }))} value={access} onChange={(next) => next && setAccess(next)} />
      <p className={property.askText}>{t.form.help[access]}</p>
      <Button fullWidth disabled={busy || access === now} aria-busy={busy} onClick={() => void go()}>
        {messages.diary.save}
      </Button>
    </DialogFrame>
  );
}
