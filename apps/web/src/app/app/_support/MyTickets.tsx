'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Badge } from '../../../components/Chip';
import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import { dateText } from '../../../lib/date';
import { nowText, useSupport } from '../../../lib/support-hours';
import { NOTE, TALK } from '../../../lib/page-icons';
import { ControlLines } from '../_admin/ControlLines';
import { AddButton, type Column, ControlCard, ControlTable, NameCell, useControlTable } from '../_admin/ControlTable';
import { FIRST, type Place, useList } from '../_admin/useList';
import enquiry from '../_enquiry/Enquiry.module.css';
import { ReportProblem } from './ReportProblem';
import styles from './Support.module.css';
import { TICKET_TONE, type TicketLine } from './support-types';

/** "Mere tickets" (Common p4): what he told us, how it stands, and which answer is new. */
export function MyTickets() {
  const { messages } = usePreferences();
  const t = messages.support;
  const wide = useControlTable();
  const contact = useSupport();
  const [place, setPlace] = useState<Place>(FIRST);
  const [report, setReport] = useState(false);
  const list = useList<TicketLine>('/my-tickets', place, setPlace);
  const one = (row: TicketLine) => `/app/my-tickets/${row.id}`;
  const state = (row: TicketLine) => (row.unread ? { tone: 'warn' as const, text: t.fresh } : { tone: TICKET_TONE[row.status], text: t.states[row.status] });
  const add = <AddButton text={t.report} onClick={() => setReport(true)} />;
  const empty = { icon: TALK, title: t.none, sub: t.noneSub, action: list.items?.length === 0 ? add : undefined };
  const columns: Column<TicketLine>[] = [
    {
      label: t.one,
      cell: (row) => (
        <Link href={one(row)} className={enquiry.cellLink}>
          <NameCell square mark={<Icon path={NOTE} size={20} strokeWidth={1.9} />} name={fill(t.number, { n: row.number })} sub={t.kinds[row.category]} />
        </Link>
      ),
    },
    { label: t.last, width: 440, cell: (row) => <span className={enquiry.wants}>{row.words}</span> },
    { label: messages.admin.status, width: 150, cell: (row) => <Badge tone={state(row).tone}>{state(row).text}</Badge> },
    { label: messages.enquiry.since, width: 120, cell: (row) => dateText(row.lastAt) },
    {
      label: messages.admin.view,
      width: 70,
      cell: (row) => (
        <Link href={one(row)} className={enquiry.arrow} aria-label={fill(t.number, { n: row.number })}>
          <Icon path={ICON.chevronRight} size={16} strokeWidth={2.2} />
        </Link>
      ),
    },
  ];
  const some = Boolean(list.items?.length);
  const open = contact ? <p className={styles.now}>{nowText(messages.supportHours, contact)}</p> : null;
  return (
    <div className={styles.page}>
      {wide ? (
        <ControlCard head={open} right={some ? add : null}>
          <ControlTable list={list} columns={columns} empty={empty} />
        </ControlCard>
      ) : (
        <ControlLines
          list={list}
          add={some ? add : null}
          strip={open}
          empty={empty}
          line={(row) => ({
            mark: <Icon path={NOTE} size={20} strokeWidth={1.9} />,
            name: fill(t.number, { n: row.number }),
            badge: state(row),
            sub: <p className={enquiry.lineSub}>{row.words}</p>,
            third: <p className={enquiry.lineSub}>{`${t.kinds[row.category]}  ·  ${dateText(row.lastAt)}`}</p>,
            href: one(row),
          })}
        />
      )}
      {report ? <ReportProblem page="/app/my-tickets" onClose={() => setReport(false)} /> : null}
    </div>
  );
}
