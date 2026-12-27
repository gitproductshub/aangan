'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Badge } from '../../../components/Chip';
import { Icon } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { dateText } from '../../../lib/date';
import { ControlLines } from '../_admin/ControlLines';
import { type Column, ControlCard, ControlTable, NameCell, useControlTable } from '../_admin/ControlTable';
import members from '../_admin/Members.module.css';
import { FIRST, type Place, useList } from '../_admin/useList';
import { LOCK } from '../_diary/DiaryFrame';
import find from '../_find/Find.module.css';
import styles from './Locker.module.css';
import { DOOR_TONE, type MyDoor } from './locker-types';

/** All projects whose papers this member asked for (Phase 7.6): a tap opens the one. */
export function MyDoors() {
  const { messages } = usePreferences();
  const t = messages.locker;
  const wide = useControlTable();
  const [place, setPlace] = useState<Place>(FIRST);
  const list = useList<MyDoor>('/locker', place, setPlace);
  const nameOf = (d: MyDoor) => d.project.name ?? t.ask.gone;
  const href = (d: MyDoor) => `/app/locker/${d.project.id}`;
  const empty = {
    icon: LOCK,
    title: t.ask.none[0] ?? '',
    sub: t.ask.none[1],
    action: (
      <Link href="/projects" prefetch={false} className={find.goFind}>
        {t.ask.find}
      </Link>
    ),
  };
  const mark = <Icon path={LOCK} size={18} strokeWidth={1.9} />;
  if (!wide)
    return (
      <ControlLines
        list={list}
        empty={empty}
        line={(d) => ({ mark, name: nameOf(d), badge: { tone: DOOR_TONE[d.state], text: t.mineState[d.state] }, sub: <p className={styles.quiet}>{`${t.asked} ${dateText(d.at)}`}</p>, href: href(d) })}
      />
    );
  const columns: Column<MyDoor>[] = [
    { label: t.project, cell: (d) => <NameCell square mark={mark} name={nameOf(d)} /> },
    { label: t.asked, width: 170, cell: (d) => dateText(d.at) },
    { label: t.until, width: 190, cell: (d) => (d.state === 'OPEN' && d.endsAt ? dateText(d.endsAt) : '—') },
    { label: messages.admin.status, width: 230, cell: (d) => <Badge tone={DOOR_TONE[d.state]}>{t.mineState[d.state]}</Badge> },
  ];
  return (
    <ControlCard head={<h2 className={members.dName}>{t.ask.list}</h2>}>
      <ControlTable
        list={list}
        columns={columns}
        empty={empty}
        action={{
          label: messages.admin.action,
          width: 110,
          cell: (d) => (
            <Link href={href(d)} className={styles.link} aria-label={`${t.open}: ${nameOf(d)}`}>
              {t.open}
            </Link>
          ),
        }}
      />
    </ControlCard>
  );
}
