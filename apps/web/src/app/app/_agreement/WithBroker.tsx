'use client';

import Link from 'next/link';
import { useCallback, useState } from 'react';
import { Badge } from '../../../components/Chip';
import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { dateText } from '../../../lib/date';
import { useRefresh } from '../_admin/useRefresh';
import { useMember } from '../member-context';
import property from '../_property/Property.module.css';
import type { ListingFull } from '../_property/property-types';
import { ForAllCard } from '../_sales/ForAllCard';
import type { ProjectOffer } from '../_sales/sales-types';
import styles from './Agreement.module.css';
import { STATE_TONE, type StandsWith } from './agreement-types';

/** On the page of a property that is live: give it to a broker, or with whom it is now. */
export function WithBroker({ listing }: { listing: ListingFull }) {
  const t = usePreferences().messages.agreement;
  const [now, setNow] = useState<{ agreement: StandsWith | null } | null>(null);
  const load = useCallback(async () => {
    const res = await api<{ agreement: StandsWith | null }>(`/my-listings/${listing.id}/broker`);
    if (res.ok) setNow(res.data);
  }, [listing.id]);
  useRefresh(load);
  const a = now?.agreement;
  if (!now || (!a && listing.status !== 'LIVE')) return null;
  const d = a && dateText(a.until);
  return (
    <section className={`${property.card} ${property.part}`}>
      <h3 className={property.partTitle}>{a ? fill(a.state === 'ACTIVE' ? t.give.active : t.give.waits, { n: a.name }) : listing.purpose === 'RENT' ? t.give.titleRent : t.give.title}</h3>
      <p className={property.nowText}>{d ? fill(a.state === 'ACTIVE' ? t.runsTo : t.answerBy, { d }) : t.give.sub}</p>
      <div className={property.acts}>
        <Link href={a ? `/app/agreements/${a.id}` : `/app/with-broker/${listing.id}`} className={`${property.act} ${property.first}`}>
          {a ? t.give.open : t.give.button}
          <Icon path={ICON.chevronRight} size={18} strokeWidth={2.2} />
        </Link>
      </div>
    </section>
  );
}

/** The same for a property of a broker: the other brokers who have it or were asked, each on a line, and one more (Phase 5.6). */
export function WithBrokers({ listing }: { listing: ListingFull }) {
  const { b2b } = usePreferences().messages.agreement;
  return <BrokersOf path={`/my-listings/${listing.id}/brokers`} give={listing.status === 'LIVE' ? `/app/with-broker/${listing.id}` : null} title={b2b.title} sub={b2b.sub} first={b2b.page[0] ?? ''} />;
}
/** And for a project of a builder (Phase 6.6) or a developer (Phase 7.10). Only a builder offers it to every broker at once (Phase 6.7). */
export function ProjectBrokers({ id, live }: { id: string; live: boolean }) {
  const { share } = usePreferences().messages.agreement;
  const [offer, setOffer] = useState<ProjectOffer | null | undefined>(undefined);
  const [round, setRound] = useState(0);
  const builder = useMember().role === 'BUILDER';
  return (
    <>
      <BrokersOf key={round} path={`/builder/projects/${id}/brokers`} give={live ? `/app/projects/${id}/brokers` : null} title={share.title} sub={share.sub} first={share.page[0] ?? ''} onOffer={setOffer} />
      {!builder || offer === undefined || (!live && !offer) ? null : <ForAllCard id={id} offer={offer} onChange={() => setRound((n) => n + 1)} />}
    </>
  );
}

/** The vendors who work on it (V4-2 "project ka kaam", P6; Phase 6.8). */
export function ProjectVendors({ id, live }: { id: string; live: boolean }) {
  const { work } = usePreferences().messages.agreement;
  return <BrokersOf path={`/builder/projects/${id}/vendors`} give={live ? `/app/projects/${id}/vendors` : null} title={work.title} sub={work.sub} first={work.page[0] ?? ''} more={work.more} />;
}

function BrokersOf({ path, give, title, sub, first, more, onOffer }: { path: string; title: string; /** The way to one more; null = not now. */ give: string | null; sub: string; first: string; /** For one more of them; else "Give to one more broker". */ more?: string; /** Of a project: how it stands in the Broker Network. */ onOffer?: (offer: ProjectOffer | null) => void }) {
  const t = usePreferences().messages.agreement;
  const [items, setItems] = useState<StandsWith[] | null>(null);
  const load = useCallback(async () => {
    const res = await api<{ items: StandsWith[]; offer?: ProjectOffer | null }>(path);
    if (!res.ok) return;
    setItems(res.data.items);
    onOffer?.(res.data.offer ?? null);
  }, [path, onOffer]);
  useRefresh(load);
  if (!items || (!give && items.length === 0)) return null;
  return (
    <section className={`${property.card} ${property.part}`} aria-label={title}>
      <h3 className={property.partTitle}>{title}</h3>
      {items.length === 0 ? <p className={property.nowText}>{sub}</p> : null}
      {items.length > 0 ? (
        <ul className={styles.withList}>
          {items.map((a) => (
            <li key={a.id}>
              <Link href={`/app/agreements/${a.id}`}>
                <span>
                  <b>{a.name}</b>
                  <span className={styles.small}>{fill(a.state === 'ACTIVE' ? t.runsTo : t.answerBy, { d: dateText(a.until) })}</span>
                </span>
                <Badge tone={STATE_TONE[a.state]}>{a.asks ? t.yourTurn : t.states[a.state]}</Badge>
                <Icon path={ICON.chevronRight} size={18} strokeWidth={2.2} />
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      {give ? (
        <div className={property.acts}>
          <Link href={give} className={`${property.act} ${property.first}`}>
            {items.length > 0 ? (more ?? t.b2b.oneMore) : first}
            <Icon path={ICON.chevronRight} size={18} strokeWidth={2.2} />
          </Link>
        </div>
      ) : null}
    </section>
  );
}
