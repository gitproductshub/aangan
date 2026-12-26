'use client';

import { ENQUIRY_STATES, type EnquiryState } from '@aangan/validation';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Badge, Chip, ChipGroup } from '../../../components/Chip';
import { Icon, ICON } from '../../../components/icons';
import { ListFooter } from '../../../components/ListFooter';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { initials, SECTION_ICON } from '../../../lib/panel-nav';
import { AddText, type Column, ControlCard, ControlTable, NameCell, Nothing, useControlTable } from '../_admin/ControlTable';
import control from '../_admin/ControlTable.module.css';
import { MemberSearch } from '../_admin/ListTools';
import { FIRST, type Place, useList } from '../_admin/useList';
import { STATE_TONE } from '../_enquiry/enquiry-types';
import enquiry from '../_enquiry/Enquiry.module.css';
import find from '../_find/Find.module.css';
import { useMember } from '../member-context';
import { BookTabs } from './BookTabs';
import { budgetOf, callText, type CustomerLine, isDue, wantsOf } from './customer-types';
import styles from './Customers.module.css';
import { DayCard } from './DayCard';

interface View {
  status: EnquiryState | null;
  due: boolean;
  text: string;
  q: string;
  place: Place;
}
const ALL: View = { status: null, due: false, text: '', q: '', place: FIRST };
/** Coming back from one customer shows the same list (this tab of the browser, this login). */
let kept: { id: string; view: View } | null = null;

/** "Customers" of a broker (P4 "Lead aur deal"; Phase 5.3): everybody he wrote down. On a computer what today brings stands above it; on a phone that is on Home, so the list comes first. */
export function CustomersScreen({ due = false, forVisit = false }: { /** Opened for today's calls. */ due?: boolean; /** "Site visit" of the Plus: first tap for whom. */ forVisit?: boolean }) {
  const { messages, locale } = usePreferences();
  const t = messages.book;
  const wide = useControlTable();
  const { id } = useMember();
  const [view, setView] = useState<View>(() => (due ? { ...ALL, due } : kept?.id === id && !forVisit ? kept.view : ALL));
  useEffect(() => {
    kept = { id, view };
  }, [id, view]);
  const change = (next: Partial<View>) => setView((v) => ({ ...v, place: FIRST, ...next }));
  const { status, q } = view;
  const asked = new URLSearchParams({ ...(status && { status }), ...(view.due && { due: '1' }), ...(q && { q }) });
  const list = useList<CustomerLine>(`/broker/customers?${asked}`, view.place, (place) => setView((v) => ({ ...v, place })));
  const href = (c: CustomerLine) => `/app/customers/${c.id}${forVisit ? '?visit=1' : ''}`;

  const add = (
    <Link href="/app/customers/add" className={control.add}>
      <AddText text={t.add} />
    </Link>
  );
  const search = <MemberSearch text={view.text} q={q} label={t.search} placeholder={t.search} book onText={(text) => setView((v) => ({ ...v, text }))} onSearch={(next) => change({ q: next })} />;
  const chips = (
    <ChipGroup label={messages.enquiry.status}>
      <Chip selected={!status && !view.due} onClick={() => change({ status: null, due: false })}>
        {messages.enquiry.all}
      </Chip>
      <Chip selected={view.due} onClick={() => change({ status: null, due: true })}>
        {t.dueChip}
      </Chip>
      {ENQUIRY_STATES.map((s) => (
        <Chip key={s} selected={status === s} onClick={() => change({ status: s, due: false })}>
          {messages.enquiry.states[s]}
        </Chip>
      ))}
    </ChipGroup>
  );
  const narrowed = status !== null || view.due || q !== '';
  const empty = narrowed
    ? {
        icon: SECTION_ICON.customers,
        title: view.due && !q ? t.noDue : messages.enquiry.noInState,
        good: view.due && !q,
        action: (
          <button type="button" className={find.goFind} onClick={() => change(ALL)}>
            {messages.enquiry.showAll}
          </button>
        ),
      }
    : {
        icon: SECTION_ICON.customers,
        title: t.none,
        sub: t.noneSub,
        action: (
          <Link href="/app/customers/add" className={find.goFind}>
            {t.add}
          </Link>
        ),
      };
  const top = forVisit ? (
    <p className={`${styles.card} ${styles.hint}`} role="note">
      {t.whoVisits}
    </p>
  ) : (
    <DayCard onAll={() => change({ ...ALL, due: true })} />
  );
  const state = (c: CustomerLine) => <Badge tone={STATE_TONE[c.status]}>{messages.enquiry.states[c.status]}</Badge>;

  if (wide) {
    const columns: Column<CustomerLine>[] = [
      {
        label: t.customer,
        width: 270,
        cell: (c) => (
          <Link href={href(c)} className={enquiry.cellLink}>
            <NameCell mark={initials(c.name)} name={c.name} sub={c.phone ? `+91 ${c.phone.slice(0, 5)} ${c.phone.slice(5)}` : t.noPhone} />
          </Link>
        ),
      },
      { label: t.wants, cell: (c) => wantsOf(c, messages, locale) },
      { label: t.budget, width: 180, cell: (c) => budgetOf(c, messages) ?? '—' },
      {
        label: t.nextCall,
        width: 160,
        cell: (c) => {
          const when = c.callAt && callText(c.callAt, t);
          return when ? isDue(c.callAt ?? '') ? <Badge tone={when.tone}>{when.text}</Badge> : when.text : '—';
        },
      },
      { label: messages.admin.status, width: 120, cell: state },
      {
        label: messages.admin.view,
        width: 70,
        cell: (c) => (
          <Link href={href(c)} className={enquiry.arrow} aria-label={`${messages.admin.view}: ${c.name}`}>
            <Icon path={ICON.chevronRight} size={16} strokeWidth={2.2} />
          </Link>
        ),
      },
    ];
    return (
      <div className={styles.page}>
        {top}
        <ControlCard
          head={<BookTabs value="mine" />}
          right={
            <div className={styles.tools}>
              {search}
              {add}
            </div>
          }
        >
          <div className={styles.chips}>{chips}</div>
          <ControlTable list={list} columns={columns} empty={empty} />
        </ControlCard>
      </div>
    );
  }
  return (
    <div className={styles.page}>
      <BookTabs value="mine" />
      {forVisit ? top : null}
      <div className={styles.phoneTools}>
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
            {list.items.map((c) => {
              const when = c.callAt && isDue(c.callAt) ? callText(c.callAt, t) : null;
              return (
                <li key={c.id}>
                  <Link href={href(c)} className={enquiry.line}>
                    <span className={enquiry.face} aria-hidden="true">
                      {initials(c.name)}
                    </span>
                    <span className={enquiry.lineText}>
                      <span className={enquiry.lineTop}>
                        <b>{c.name}</b>
                        {when ? <Badge tone={when.tone}>{when.text}</Badge> : state(c)}
                      </span>
                      <span className={enquiry.lineSub}>{wantsOf(c, messages, locale)}</span>
                      {c.max === null ? null : <span className={enquiry.lineSub}>{budgetOf(c, messages)}</span>}
                    </span>
                    <Icon path={ICON.chevronRight} size={18} className={enquiry.go} />
                  </Link>
                </li>
              );
            })}
          </ul>
          <ListFooter {...list.pager} />
        </>
      )}
    </div>
  );
}
