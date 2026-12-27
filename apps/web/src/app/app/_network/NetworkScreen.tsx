'use client';

import { LISTING_PURPOSES, type ListingPurpose } from '@aangan/validation';
import Link from 'next/link';
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { Badge, Chip, ChipGroup } from '../../../components/Chip';
import { Icon } from '../../../components/icons';
import { ListFooter } from '../../../components/ListFooter';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { PropertyTile, Tiles } from '../../../components/property/PropertyTile';
import { SkeletonList } from '../../../components/Skeleton';
import { api } from '../../../lib/api';
import { feeText } from '../_agreement/agreement-types';
import agreement from '../_agreement/Agreement.module.css';
import { AddText, ControlTabs, Nothing } from '../_admin/ControlTable';
import control from '../_admin/ControlTable.module.css';
import { MemberSearch } from '../_admin/ListTools';
import { useRefresh } from '../_admin/useRefresh';
import { FIRST, type Place, useList } from '../_admin/useList';
import customers from '../_customers/Customers.module.css';
import diary from '../_diary/Diary.module.css';
import find from '../_find/Find.module.css';
import { FORM_ICON, STATUS_TONE, wordsFor } from '../_property/property-types';
import { fill } from '../../../i18n/config';
import { useMember } from '../member-context';
import styles from './Network.module.css';
import { NetworkProjects } from './NetworkProjects';
import { LOCK, type MyNetworkLine, type NetworkGlimpse, type NetworkLine, standOf, takenText } from './network-types';

type Tab = 'all' | 'projects' | 'mine';
interface View {
  tab: Tab;
  purpose: ListingPurpose | null;
  text: string;
  q: string;
  place: Place;
}
const ALL: View = { tab: 'all', purpose: null, text: '', q: '', place: FIRST };
/** Coming back from one shows the same page of the list (this tab of the browser), only to the same broker. */
let kept: { id: string; view: View } | null = null;

/** The Broker Network (P4 Network, V3-9; Phase 5.7): what all brokers put in, with terms that are fixed; the projects of builders for all brokers (Phase 6.7); and his own ones. */
export function NetworkScreen() {
  const { messages } = usePreferences();
  const t = messages.network;
  const { id, status } = useMember();
  const demo = status === 'DEMO';
  const [view, setView] = useState<View>(() => (kept?.id === id ? kept.view : ALL));
  useEffect(() => {
    kept = { id, view };
  }, [id, view]);
  const change = (next: Partial<View>) => setView((v) => ({ ...v, place: FIRST, ...next }));
  const { tab, purpose, q } = view;
  const all = tab === 'all';
  const put = (
    <Link href="/app/network/put" className={control.add}>
      <AddText text={t.put} />
    </Link>
  );
  return (
    <div className={customers.page}>
      <div className={diary.top}>
        <ControlTabs
          label={t.which}
          options={[
            { value: 'all', label: t.tabs.all },
            { value: 'projects', label: messages.agreement.share.tabs.projects },
            { value: 'mine', label: t.tabs.mine },
          ]}
          value={tab}
          onChange={(next: Tab) => next !== tab && change({ tab: next })}
        />
        <div className={diary.topRight}>
          {all && !demo ? <MemberSearch text={view.text} q={q} label={t.search} placeholder={t.search} book onText={(text) => setView((v) => ({ ...v, text }))} onSearch={(next) => change({ q: next })} /> : null}
          {tab === 'projects' ? null : put}
        </div>
      </div>
      {tab === 'projects' ? (
        <NetworkProjects demo={demo} place={view.place} onPlace={(place) => setView((v) => ({ ...v, place }))} />
      ) : !all ? (
        <Mine place={view.place} onPlace={(place) => setView((v) => ({ ...v, place }))} />
      ) : demo ? (
        <Glimpse />
      ) : (
        <>
          <ChipGroup label={t.which}>
            <Chip selected={!purpose} onClick={() => change({ purpose: null })}>
              {messages.admin.all}
            </Chip>
            {LISTING_PURPOSES.map((p) => (
              <Chip key={p} selected={purpose === p} onClick={() => change({ purpose: p })}>
                {p === 'RENT' ? messages.site.forRent : messages.site.forSale}
              </Chip>
            ))}
          </ChipGroup>
          <All view={view} onPlace={(place) => setView((v) => ({ ...v, place }))} onAll={() => change({ purpose: null, text: '', q: '' })} />
        </>
      )}
    </div>
  );
}

const None = ({ children }: { children: ReactNode }) => <div className={`${find.card} ${find.none}`}>{children}</div>;
function PutLink() {
  return (
    <Link href="/app/network/put" className={find.goFind}>
      {usePreferences().messages.network.put}
    </Link>
  );
}

function All({ view: { purpose, q, place }, onPlace, onAll }: { view: View; onPlace: (place: Place) => void; onAll: () => void }) {
  const { messages } = usePreferences();
  const { network: t, agreement: words } = messages;
  const list = useList<NetworkLine>(`/network?${new URLSearchParams({ ...(purpose && { purpose }), ...(q && { q }) })}`, place, onPlace);
  if (!list.items) return list.failed ? <LoadFailed onRetry={() => void list.load()} /> : <SkeletonList rows={3} label={messages.common.loading} />;
  if (list.items.length === 0)
    return (
      <None>
        {purpose || q ? (
          <Nothing
            icon={FORM_ICON.HOME}
            title={messages.diary.nothing}
            action={
              <button type="button" className={find.goFind} onClick={onAll}>
                {messages.diary.showAll}
              </button>
            }
          />
        ) : (
          <Nothing icon={FORM_ICON.HOME} title={t.none} sub={t.noneSub} action={<PutLink />} />
        )}
      </None>
    );
  return (
    <>
      <Tiles panel>
        {list.items.map((n, i) => {
          const [tone, stand] = standOf(n, t);
          return (
            <li key={n.id}>
              <PropertyTile line={n.property} href={n.mine ? `/app/listings/${n.property.id}` : n.agreement ? `/app/agreements/${n.agreement.id}` : `/app/network/${n.property.id}`} eager={i < 2} state={<Badge tone={tone}>{stand}</Badge>} />
              <p className={agreement.under}>
                <b>{n.from}</b>
                <span>{[feeText(n.terms, 'NETWORK', words), fill(words.daysOf, { n: n.terms.days })].join('  ·  ')}</span>
              </p>
            </li>
          );
        })}
      </Tiles>
      <ListFooter {...list.pager} />
    </>
  );
}

function Mine({ place, onPlace }: { place: Place; onPlace: (place: Place) => void }) {
  const { messages } = usePreferences();
  const { network: t, agreement: words } = messages;
  const list = useList<MyNetworkLine>('/network/mine', place, onPlace);
  if (!list.items) return list.failed ? <LoadFailed onRetry={() => void list.load()} /> : <SkeletonList rows={3} label={messages.common.loading} />;
  if (list.items.length === 0)
    return (
      <None>
        <Nothing icon={FORM_ICON.HOME} title={t.noMine} sub={t.noMineSub} action={<PutLink />} />
      </None>
    );
  return (
    <>
      <Tiles panel>
        {list.items.map((n, i) => (
          <li key={n.id}>
            <PropertyTile
              line={{ ...n.listing, sold: n.listing.status === 'SOLD' }}
              href={`/app/listings/${n.listing.id}`}
              eager={i < 2}
              state={n.asks > 0 ? <Badge tone="warn">{fill(t.asks, { n: n.asks })}</Badge> : n.listing.status === 'SOLD' ? null : <Badge tone={STATUS_TONE[n.listing.status]}>{wordsFor(messages.property, n.listing).status[n.listing.status]}</Badge>}
            />
            <p className={agreement.under}>
              <b>{[t.access[n.access], takenText(n.taken, t)].filter(Boolean).join('  ·  ')}</b>
              <span>{[feeText(n.terms, 'NETWORK', words), n.listing.offWebsite ? t.offWebsite : null].filter(Boolean).join('  ·  ')}</span>
            </p>
          </li>
        ))}
      </Tiles>
      <ListFooter {...list.pager} />
    </>
  );
}

/** V3-11: how many there are, a few without a name, and that the rest comes with a plan. The server sends nothing more. */
function Glimpse() {
  const { messages } = usePreferences();
  const t = messages.network;
  const [seen, setSeen] = useState<NetworkGlimpse | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    const res = await api<NetworkGlimpse>('/network/glimpse');
    setFailed(!res.ok);
    if (res.ok) setSeen(res.data);
  }, []);
  useRefresh(load);
  if (!seen) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={3} label={messages.common.loading} />;
  if (seen.total === 0)
    return (
      <None>
        <Nothing icon={FORM_ICON.HOME} title={t.none} sub={t.noneSub} action={<PutLink />} />
      </None>
    );
  return (
    <>
      <section className={`${customers.card} ${styles.count}`} aria-label={t.title}>
        <p className={styles.number}>
          <b>{seen.total}</b> {t.demo.count}
        </p>
        <p className={styles.words}>{t.demo.sub}</p>
      </section>
      <Tiles panel>
        {seen.items.map((l, i) => (
          <li key={l.id}>
            <PropertyTile line={l} eager={i < 2} />
            <p className={styles.locked}>
              <Icon path={LOCK} size={16} strokeWidth={2} />
              {t.demo.lock}
            </p>
          </li>
        ))}
      </Tiles>
    </>
  );
}
