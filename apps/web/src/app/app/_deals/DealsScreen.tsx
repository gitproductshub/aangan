'use client';

import { OPEN_STAGES, type DealStage } from '@aangan/validation';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Badge, Chip, ChipGroup } from '../../../components/Chip';
import { Icon, ICON } from '../../../components/icons';
import { ListFooter } from '../../../components/ListFooter';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { api } from '../../../lib/api';
import { priceText, rupees } from '../../../lib/money';
import { ADD_ICON, initials } from '../../../lib/panel-nav';
import { AddText, type Column, ControlCard, ControlTable, NameCell, Nothing, useControlTable } from '../_admin/ControlTable';
import control from '../_admin/ControlTable.module.css';
import { MemberSearch } from '../_admin/ListTools';
import { FIRST, type Place, useList } from '../_admin/useList';
import { useRefresh } from '../_admin/useRefresh';
import book from '../_customers/Customers.module.css';
import enquiry from '../_enquiry/Enquiry.module.css';
import find from '../_find/Find.module.css';
import { useMember } from '../member-context';
import { amountText, daysText, type DealLine, type DealSummary, placeText, stageTone } from './deal-types';
import styles from './Deals.module.css';
import { DealTabs } from './DealTabs';
import { StageDots } from './StageDots';

type Show = 'OPEN' | DealStage;
interface View {
  show: Show;
  text: string;
  q: string;
  place: Place;
}
const ALL: View = { show: 'OPEN', text: '', q: '', place: FIRST };
/** Coming back from one deal shows the same list (this tab of the browser, this login). */
let kept: { id: string; view: View } | null = null;

export function useDealSummary(): DealSummary | null {
  const [summary, setSummary] = useState<DealSummary | null>(null);
  const load = useCallback(async () => {
    const res = await api<DealSummary>('/broker/deals/summary');
    if (res.ok) setSummary(res.data);
  }, []);
  useRefresh(load);
  return summary;
}

/** "Deals" of a broker (P4 "deal kis stage me hai"; Phase 5.4): on top the five stages with how many stand there, a tap shows them; below the deals. */
export function DealsScreen() {
  const { messages, locale } = usePreferences();
  const t = messages.deal;
  const wide = useControlTable();
  const { id } = useMember();
  const summary = useDealSummary();
  const [view, setView] = useState<View>(() => (kept?.id === id ? kept.view : ALL));
  useEffect(() => {
    kept = { id, view };
  }, [id, view]);
  const change = (next: Partial<View>) => setView((v) => ({ ...v, place: FIRST, ...next }));
  const { show, q } = view;
  const list = useList<DealLine>(`/broker/deals?${new URLSearchParams({ show, ...(q && { q }) })}`, view.place, (place) => setView((v) => ({ ...v, place })));

  const add = (
    <Link href="/app/deals/add" className={control.add}>
      <AddText text={t.add} />
    </Link>
  );
  const search = <MemberSearch text={view.text} q={q} label={t.search} placeholder={t.search} book onText={(text) => setView((v) => ({ ...v, text }))} onSearch={(next) => change({ q: next })} />;
  const strip = (
    <div role="group" aria-label={t.stage} className={`${book.card} ${styles.strip}`}>
      {OPEN_STAGES.map((s) => {
        const { n = 0, amount = 0 } = summary?.stages[s] ?? {};
        return (
          <button key={s} type="button" aria-pressed={show === s} aria-label={`${t.stageLong[s]}: ${n}`} data-some={n > 0 ? '' : undefined} className={styles.step} onClick={() => change({ show: show === s ? 'OPEN' : s })}>
            <b>{summary ? n : '–'}</b>
            <span>{t.stages[s]}</span>
            {wide ? <small>{amount > 0 ? priceText(amount, messages.money) : '—'}</small> : null}
          </button>
        );
      })}
    </div>
  );
  const chips = (
    <ChipGroup label={messages.enquiry.status}>
      {(['OPEN', 'DONE', 'LOST'] as const).map((s) => (
        <Chip key={s} selected={show === s} onClick={() => change({ show: s })}>
          {s === 'OPEN' ? t.running : t.stages[s]}
        </Chip>
      ))}
    </ChipGroup>
  );
  const nothingYet = summary !== null && Object.values(summary.stages).every((s) => s.n === 0);
  const empty = nothingYet
    ? {
        icon: ADD_ICON.deal,
        title: t.none,
        sub: t.noneSub,
        action: (
          <Link href="/app/deals/add" className={find.goFind}>
            {t.add}
          </Link>
        ),
      }
    : {
        icon: ADD_ICON.deal,
        title: messages.enquiry.noInState,
        action: (
          <button type="button" className={find.goFind} onClick={() => change(ALL)}>
            {messages.enquiry.showAll}
          </button>
        ),
      };
  const kindBadge = (d: DealLine) => t.kinds[d.kind];

  if (wide) {
    const columns: Column<DealLine>[] = [
      {
        label: t.who,
        width: 240,
        cell: (d) => (
          <Link href={`/app/deals/${d.id}`} className={enquiry.cellLink}>
            <NameCell mark={initials(d.name)} name={d.name} sub={t.kindLong[d.kind]} />
          </Link>
        ),
      },
      { label: t.property, cell: (d) => placeText(d, messages, locale) ?? '—' },
      { label: t.price, width: 170, cell: (d) => (d.amount === null ? '—' : amountText(d.kind, d.amount, messages)) },
      { label: t.commission, width: 140, cell: (d) => (d.feeTotal === null ? '—' : <b>{rupees(d.feeTotal)}</b>) },
      {
        label: t.stage,
        width: 200,
        cell: (d) => (
          <span className={styles.stageCell}>
            <span>
              {t.stageLong[d.stage]} <small>{daysText(d.stageAt, t)}</small>
            </span>
            <StageDots stage={d.stage} />
          </span>
        ),
      },
      {
        label: messages.admin.view,
        width: 70,
        cell: (d) => (
          <Link href={`/app/deals/${d.id}`} className={enquiry.arrow} aria-label={`${messages.admin.view}: ${d.name}`}>
            <Icon path={ICON.chevronRight} size={16} strokeWidth={2.2} />
          </Link>
        ),
      },
    ];
    return (
      <div className={book.page}>
        {strip}
        <ControlCard
          head={<DealTabs value="deals" />}
          right={
            <div className={book.tools}>
              {search}
              {add}
            </div>
          }
        >
          <div className={book.chips}>{chips}</div>
          <ControlTable list={list} columns={columns} empty={empty} />
        </ControlCard>
      </div>
    );
  }
  return (
    <div className={book.page}>
      <DealTabs value="deals" />
      {strip}
      <div className={book.phoneTools}>
        {search}
        {add}
      </div>
      {chips}
      {!list.items ? (
        list.failed ? (
          <LoadFailed onRetry={() => void list.load()} />
        ) : (
          <SkeletonList rows={4} label={messages.common.loading} />
        )
      ) : list.items.length === 0 ? (
        <div className={`${find.card} ${find.none}`}>
          <Nothing {...empty} />
        </div>
      ) : (
        <>
          <ul className={`${find.card} ${enquiry.lines}`}>
            {list.items.map((d) => (
              <li key={d.id}>
                <Link href={`/app/deals/${d.id}`} className={enquiry.line}>
                  <span className={enquiry.face} aria-hidden="true">
                    {initials(d.name)}
                  </span>
                  <span className={enquiry.lineText}>
                    <span className={enquiry.lineTop}>
                      <b>{d.name}</b>
                      <Badge tone={stageTone(d.stage)}>{t.stages[d.stage]}</Badge>
                    </span>
                    <span className={enquiry.lineSub}>{[kindBadge(d), placeText(d, messages, locale) ?? t.noPlace].join(': ')}</span>
                    <span className={styles.lineEnd}>
                      <span>{d.amount === null ? '' : amountText(d.kind, d.amount, messages)}</span>
                      <StageDots stage={d.stage} />
                    </span>
                  </span>
                  <Icon path={ICON.chevronRight} size={18} className={enquiry.go} />
                </Link>
              </li>
            ))}
          </ul>
          <ListFooter {...list.pager} />
        </>
      )}
    </div>
  );
}
