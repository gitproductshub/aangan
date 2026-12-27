'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Icon } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { dateText } from '../../../lib/date';
import { ControlLines } from '../_admin/ControlLines';
import { type Column, ControlCard, ControlTable, NameCell, useControlTable } from '../_admin/ControlTable';
import members from '../_admin/Members.module.css';
import { FIRST, type Place, useList } from '../_admin/useList';
import { LAND_ICON } from '../_developer/land-types';
import { RUPEE } from '../_developer/money-types';
import find from '../_find/Find.module.css';
import styles from '../_locker/Locker.module.css';
import { detailsText, type MyAsk } from './partner-types';

/** What a member asked developers himself: to invest, or to build on his land (Phase 7.7). */
export function MyAsks() {
  const { messages } = usePreferences();
  const t = messages.partner;
  const wide = useControlTable();
  const [place, setPlace] = useState<Place>(FIRST);
  const list = useList<MyAsk>('/partners', place, setPlace);
  const nameOf = (a: MyAsk) => (a.kind === 'INVEST' ? a.project : a.company) ?? t.gone;
  const href = (a: MyAsk) => (a.kind === 'INVEST' ? `/app/invest/${a.projectId}` : `/app/partner/${a.companyId}`);
  const mark = (a: MyAsk) => <Icon path={a.kind === 'INVEST' ? RUPEE : LAND_ICON} size={18} strokeWidth={1.9} />;
  const said = (a: MyAsk) => detailsText(a.details, messages);
  const empty = {
    icon: RUPEE,
    title: t.none[0] ?? '',
    sub: t.none[1],
    action: (
      <Link href="/projects" prefetch={false} className={find.goFind}>
        {messages.locker.ask.find}
      </Link>
    ),
  };
  if (!wide)
    return (
      <ControlLines
        list={list}
        empty={empty}
        line={(a) => ({ mark: mark(a), name: nameOf(a), sub: <p className={styles.quiet}>{[t.mine[a.kind], said(a)].filter(Boolean).join(' · ')}</p>, third: <p className={styles.quiet}>{`${messages.locker.asked} ${dateText(a.at)}`}</p>, href: href(a) })}
      />
    );
  const columns: Column<MyAsk>[] = [
    { label: messages.locker.company, cell: (a) => <NameCell square mark={mark(a)} name={nameOf(a)} sub={a.kind === 'INVEST' ? (a.company ?? undefined) : undefined} /> },
    { label: t.what, width: 220, cell: (a) => t.mine[a.kind] },
    { label: t.said, width: 220, cell: (a) => said(a) ?? '—' },
    { label: messages.locker.asked, width: 150, cell: (a) => dateText(a.at) },
  ];
  return (
    <ControlCard head={<h2 className={members.dName}>{t.list}</h2>}>
      <ControlTable
        list={list}
        columns={columns}
        empty={empty}
        action={{
          label: messages.admin.action,
          width: 110,
          cell: (a) => (
            <Link href={href(a)} className={styles.link} aria-label={`${messages.locker.open}: ${nameOf(a)}`}>
              {messages.locker.open}
            </Link>
          ),
        }}
      />
    </ControlCard>
  );
}
