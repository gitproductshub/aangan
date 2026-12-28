'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Badge } from '../../../components/Chip';
import { Icon, ICON } from '../../../components/icons';
import { ListFooter } from '../../../components/ListFooter';
import { LoadFailed } from '../../../components/LoadFailed';
import { OptionGroup } from '../../../components/OptionGroup';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { type Column, ControlCard, ControlTable, NameCell, Nothing, useControlTable } from '../_admin/ControlTable';
import { FIRST, type Place, useList } from '../_admin/useList';
import enquiry from '../_enquiry/Enquiry.module.css';
import find from '../_find/Find.module.css';
import { useMember } from '../member-context';
import { AboutPicture } from './AboutPicture';
import { AGREEMENT_TABS, type AgreementLine, type AgreementTab, aboutOf, dateLine, feeText, STATE_TONE } from './agreement-types';
import { useAgreementNumbers } from './useAgreementNumbers';

export const PAPER = 'M7 3h7l5 5v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM14 3v5h5M9 13h6M9 17h4';
interface View {
  tab: AgreementTab;
  place: Place;
}
/** Coming back from one agreement shows the same list (this tab of the browser, this login). */
let kept: { key: string; view: View } | null = null;

/** "Mere samjhaute" (V4-6): what waits for me, what I sent, what is active, the old ones. */
export function AgreementsScreen({ start }: { start: AgreementTab | null }) {
  const { messages, locale } = usePreferences();
  const t = messages.agreement;
  const wide = useControlTable();
  const { id: key, role } = useMember();
  const [view, setView] = useState<View>(() => (start ? { tab: start, place: FIRST } : kept?.key === key ? kept.view : { tab: 'waiting', place: FIRST }));
  useEffect(() => {
    kept = { key, view };
  }, [key, view]);
  const { tab } = view;
  const waiting = useAgreementNumbers();
  const list = useList<AgreementLine>(`/agreements?tab=${tab}`, view.place, (place) => setView({ tab, place }));
  const tabs = (
    <OptionGroup label={t.which} look={wide ? 'compact' : 'tabs'} options={AGREEMENT_TABS.map((value) => ({ value, label: value === 'waiting' && waiting ? `${t.tabs[value]} (${waiting})` : t.tabs[value] }))} value={tab} onChange={(next: AgreementTab) => setView({ tab: next, place: FIRST })} />
  );
  const state = (a: AgreementLine) => <Badge tone={a.turn === 'ME' ? 'warn' : STATE_TONE[a.state]}>{a.turn === 'ME' ? t.yourTurn : t.states[a.state]}</Badge>;
  const terms = (a: AgreementLine) => (a.terms ? feeText(a.terms, a.kind, t) : a.mine ? '—' : t.helper);
  const empty = { icon: PAPER, title: t.none[tab], sub: role === 'DEVELOPER' ? messages.developerHome.noAgreements : t.noneSub, action: role === 'BUILDER' || role === 'DEVELOPER' ? (
    <Link href="/app/projects" className={find.goFind}>
      {messages.projects.title}
    </Link>
  ) : role === 'CUSTOMER' || role === 'BROKER' ? (
    <Link href="/app/with-broker" className={find.goFind}>
      {role === 'BROKER' ? t.b2b.page[0] : messages.customer.jobs.withBroker[0]}
    </Link>
  ) : undefined };

  if (wide) {
    const columns: Column<AgreementLine>[] = [
      {
        label: t.glimpse,
        cell: (a) => (
          <Link href={`/app/agreements/${a.id}`} className={enquiry.cellLink}>
            <NameCell
              square
              mark={
                <span className={enquiry.fill}>
                  <AboutPicture agreement={a} />
                </span>
              }
              name={aboutOf(a, messages, locale).what}
              sub={a.number}
            />
          </Link>
        ),
      },
      { label: t.with, width: 200, cell: (a) => a.other },
      { label: role === 'VENDOR' ? t.work.fee : role === 'BUILDER' ? t.work.list.fee : role === 'DEVELOPER' ? messages.sales.amount : t.fee, width: 170, cell: terms },
      { label: messages.admin.status, width: 140, cell: state },
      { label: t.until, width: 220, cell: (a) => dateLine(a, t) },
      {
        label: messages.admin.view,
        width: 70,
        cell: (a) => (
          <Link href={`/app/agreements/${a.id}`} className={enquiry.arrow} aria-label={`${t.one}: ${a.other}`}>
            <Icon path={ICON.chevronRight} size={16} strokeWidth={2.2} />
          </Link>
        ),
      },
    ];
    return (
      <div className={enquiry.page}>
        <ControlCard head={tabs}>
          <ControlTable list={list} columns={columns} empty={empty} />
        </ControlCard>
      </div>
    );
  }
  return (
    <div className={enquiry.page}>
      {tabs}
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
            {list.items.map((a) => (
              <li key={a.id}>
                <Link href={`/app/agreements/${a.id}`} className={enquiry.line}>
                  <span className={enquiry.shot} aria-hidden="true">
                    <AboutPicture agreement={a} />
                  </span>
                  <span className={enquiry.lineText}>
                    <span className={enquiry.lineTop}>
                      <b>{a.other}</b>
                      {state(a)}
                    </span>
                    <span className={enquiry.lineSub}>{aboutOf(a, messages, locale).what}</span>
                    <span className={enquiry.lineSub}>{dateLine(a, t)}</span>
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
