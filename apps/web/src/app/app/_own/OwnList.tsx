'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '../../../components/Button';
import { Badge } from '../../../components/Chip';
import { Icon, ICON } from '../../../components/icons';
import { ListFooter } from '../../../components/ListFooter';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { SECTION_ICON } from '../../../lib/panel-nav';
import queue from '../_admin/Approvals.module.css';
import { AddText, type Column, ControlCard, ControlTable, NameCell, Nothing, useControlTable } from '../_admin/ControlTable';
import control from '../_admin/ControlTable.module.css';
import look from '../_admin/Listings.module.css';
import { Mark } from '../_admin/ListingsScreen';
import members from '../_admin/Members.module.css';
import { TickBox } from '../_admin/TickBox';
import { useTicked } from '../_admin/useApprovals';
import { FIRST, type Place, useList } from '../_admin/useList';
import { useRefresh } from '../_admin/useRefresh';
import { AskCard } from '../_property/AskCard';
import { headOf, placeOf, priceOf, STATUS_TONE } from '../_property/property-types';
import { StillThere, useMySummary } from '../_property/StillThere';
import styles from './Own.module.css';
import { ACTS_OF, formOf, OWN_TABS, type OwnAct, type OwnLine, type OwnNumbers, type OwnTab } from './own-types';
import { useOwnAct } from './PlaceCard';

const PICK = 'M9 11l3 3l8-8M20 12v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9';
/** Coming back from one shows the same list (this tab of the browser). */
let kept: { tab: OwnTab; place: Place } | null = null;
const fromAddress = (): OwnTab | undefined => OWN_TABS.find((tab) => tab === new URLSearchParams(window.location.search).get('tab'));

/** Where it stands, and with whom. */
function Places({ l }: { l: OwnLine }) {
  const { messages } = usePreferences();
  const t = messages.own;
  if (l.status === 'DRAFT') return <Badge tone={l.complete ? 'info' : 'warn'}>{l.complete ? t.ready : t.half}</Badge>;
  const live = l.status === 'LIVE';
  return (
    <span className={styles.places}>
      {live ? null : <Badge tone={STATUS_TONE[l.status]}>{messages.property.status[l.status]}</Badge>}
      {live && !l.offWebsite ? <Badge tone="ok">{t.tabs.website}</Badge> : null}
      {live && l.network ? <Badge tone="info">{t.tabs.network}</Badge> : null}
      {l.brokers > 0 ? <Badge tone="info">{fill(t.withN, { n: l.brokers })}</Badge> : null}
      {l.asked > 0 ? <Badge tone="warn">{fill(t.askedN, { n: l.asked })}</Badge> : null}
      {live && l.offWebsite && !l.network && l.brokers + l.asked === 0 ? <Badge tone="off">{t.half}</Badge> : null}
    </span>
  );
}

/** Home while Super Admin works as Aangan (V4 point 9; Phase 10.9): "Saved" and where each one went, one by one or many at once. */
export function OwnList() {
  const { messages, locale } = usePreferences();
  const t = messages.own;
  const wide = useControlTable();
  const router = useRouter();
  const act = useOwnAct();
  const [view, setView] = useState<{ tab: OwnTab; place: Place }>(() => {
    const tab = fromAddress();
    return tab ? { tab, place: FIRST } : (kept ?? { tab: 'saved', place: FIRST });
  });
  useEffect(() => {
    kept = view;
  }, [view]);
  const { tab } = view;
  const list = useList<OwnLine>(`/own?tab=${tab}`, view.place, (place) => setView((v) => ({ ...v, place })));
  const [numbers, setNumbers] = useState<OwnNumbers | null>(null);
  const loadNumbers = useCallback(async () => {
    const res = await api<OwnNumbers>('/own/numbers');
    if (res.ok) setNumbers(res.data);
  }, []);
  useRefresh(loadNumbers);
  const { summary, reload } = useMySummary();
  const again = async () => {
    await Promise.all([list.load(), loadNumbers(), reload()]);
  };
  const rows = list.items ?? [];
  const acts = ACTS_OF[tab];
  const tick = useTicked(rows, (l) => acts.length > 0 && (l.status !== 'DRAFT' || l.complete));
  const [picking, setPicking] = useState(false);
  const [asking, setAsking] = useState<'publish' | 'unpublish' | null>(null);
  const selecting = picking && tick.ready.length > 0;
  const stop = () => {
    setPicking(false);
    setAsking(null);
    tick.clear();
  };
  const show = (next: OwnTab) => {
    stop();
    setView({ tab: next, place: FIRST });
  };
  const ids = tick.ticked.map((l) => l.id);
  const go = (what: OwnAct) => (what === 'network' || what === 'give' ? router.push(formOf(what, ids)) : setAsking(what));

  const tabs = (
    <div role="group" aria-label={t.where} className={members.tabs}>
      {/* Only what there is; the first four always. */}
      {OWN_TABS.filter((one) => (one !== 'sold' && one !== 'over') || one === tab || numbers?.[one]).map((one) => (
        <button key={one} type="button" aria-pressed={one === tab} className={members.tab} onClick={() => show(one)}>
          {t.tabs[one]}
          {numbers ? <span className={members.tabCount}>{numbers[one]}</span> : null}
        </button>
      ))}
    </div>
  );
  const add = (
    <Link href="/app/listings/add" className={`${control.add} ${styles.add}`}>
      <AddText text={messages.property.add} />
    </Link>
  );
  const pickButton =
    tick.ready.length > 0 && !selecting ? (
      <button type="button" className={queue.link} onClick={() => setPicking(true)}>
        <Icon path={PICK} size={18} />
        {messages.admin.select}
      </button>
    ) : null;
  const bar = selecting ? (
    <div className={queue.bar}>
      <button type="button" role="checkbox" aria-checked={tick.state} className={queue.all} onClick={tick.toggleAll}>
        <TickBox size={wide ? 20 : 24} />
        {messages.admin.selectAll}
      </button>
      <button type="button" className={queue.link} onClick={stop}>
        {messages.common.cancel}
      </button>
    </div>
  ) : null;
  const bulk = selecting ? (
    <div className={`${queue.approveBar} ${styles.bulk}`}>
      <span aria-live="polite">{fill(messages.admin.selected, { n: ids.length })}</span>
      <div>
        {acts.map((what, i) => (
          <Button key={what} size="md" variant={i === 0 ? 'primary' : 'outline'} disabled={ids.length === 0} onClick={() => go(what)}>
            {t.acts[what]}
          </Button>
        ))}
      </div>
    </div>
  ) : null;
  const [askTitle = '', askSub = ''] = asking ? t[`${asking}Ask`] : [];
  const dialog = asking ? (
    <AskCard
      title={askTitle}
      sub={`${fill(t.chosen, { n: ids.length })}. ${askSub}`}
      button={asking === 'publish' ? t.publishGo : t.acts.unpublish}
      yes={() =>
        act(asking, ids, () => {
          stop();
          void again();
        })
      }
      onClose={() => setAsking(null)}
    />
  ) : null;
  const [none = '', noneSub] = t.none[tab];
  const empty = { icon: SECTION_ICON.listings, title: none, sub: noneSub || undefined, action: tab === 'saved' ? add : undefined };
  const still = <StillThere summary={summary} reload={again} />;
  if (wide) {
    const columns: Column<OwnLine>[] = [
      {
        label: messages.listings.property,
        cell: (l) => (
          <div className={look.first}>
            {selecting ? (
              tick.can(l) ? (
                <button type="button" role="checkbox" aria-checked={tick.has(l)} aria-label={`${messages.admin.select}: ${headOf(l, messages, locale)}`} className={queue.tickButton} onClick={() => tick.toggle(l)}>
                  <TickBox size={20} />
                </button>
              ) : (
                <span className={members.noTick} />
              )
            ) : null}
            <NameCell square mark={<Mark listing={l} />} name={headOf(l, messages, locale)} sub={placeOf(l, locale)} />
          </div>
        ),
      },
      { label: messages.listings.price, width: 200, cell: (l) => <span className={look.strong}>{priceOf(l, messages)}</span> },
      { label: t.where, width: 320, cell: (l) => <Places l={l} /> },
    ];
    return (
      <>
        {still}
        <ControlCard
          head={tabs}
          right={
            <div className={look.right}>
              {pickButton}
              {add}
            </div>
          }
        >
          {bar}
          <ControlTable
            list={{ ...list, pager: selecting ? undefined : list.pager }}
            columns={columns}
            empty={empty}
            action={{
              label: messages.admin.action,
              width: 130,
              cell: (l) => (
                <Link href={`/app/listings/${l.id}`} prefetch={false} className={`${members.open} ${look.openLink}`} aria-label={`${messages.admin.view}: ${headOf(l, messages, locale)}`}>
                  {messages.admin.view}
                </Link>
              ),
            }}
          />
          {bulk}
        </ControlCard>
        {dialog}
      </>
    );
  }
  const inside = (l: OwnLine, end: React.ReactNode) => (
    <>
      <span className={`${members.avatar} ${members.square}`} aria-hidden="true">
        <Mark listing={l} size={22} />
      </span>
      <span className={members.whoText}>
        <span className={members.lineName}>{headOf(l, messages, locale)}</span>
        <span className={look.bottom}>
          <b>{priceOf(l, messages)}</b>
        </span>
        <Places l={l} />
      </span>
      {end}
    </>
  );
  return (
    <div className={members.page}>
      {still}
      <div className={members.panel}>
        <div className={members.tools}>
          {tabs}
          {rows.length > 0 ? add : null}
        </div>
        {!list.items ? (
          <div className={members.quiet}>{list.failed ? <LoadFailed onRetry={() => void list.load()} /> : <SkeletonList rows={5} label={messages.common.loading} />}</div>
        ) : rows.length === 0 ? (
          <div className={look.empty}>
            <Nothing {...empty} />
          </div>
        ) : (
          <>
            {bar ?? (
              <div className={queue.bar}>
                <p className={queue.showing}>{fill(messages.pagination.showing, { a: list.pager.from, b: list.pager.to, n: list.total })}</p>
                {pickButton}
              </div>
            )}
            <ul className={`${members.lines} ${styles.lines}`}>
              {rows.map((l) => (
                <li key={l.id}>
                  {!selecting ? (
                    <Link href={`/app/listings/${l.id}`} prefetch={false} className={members.line}>
                      {inside(
                        l,
                        <span className={members.go}>
                          <Icon path={ICON.chevronRight} size={18} strokeWidth={2.4} />
                        </span>,
                      )}
                    </Link>
                  ) : tick.can(l) ? (
                    <button type="button" role="checkbox" aria-checked={tick.has(l)} className={`${members.line} ${members.pick}`} onClick={() => tick.toggle(l)}>
                      <TickBox />
                      {inside(l, null)}
                    </button>
                  ) : (
                    <div className={members.line}>
                      <span className={members.noTick} />
                      {inside(l, null)}
                    </div>
                  )}
                </li>
              ))}
            </ul>
            {bulk ?? (
              <div className={members.foot}>
                <ListFooter {...list.pager} />
              </div>
            )}
          </>
        )}
      </div>
      {dialog}
    </div>
  );
}
