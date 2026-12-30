'use client';

import { supportOpen, supportTime } from '@aangan/validation';
import { type SupportContact, useSupport } from '../../../lib/support-hours';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { usePreferences } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import { initials, SECTION_ICON } from '../../../lib/panel-nav';
import { Nothing } from '../_admin/ControlTable';
import { DashCard, ViewAll } from '../_admin/DashParts';
import { waitedText } from '../_admin/member-types';
import { spanText } from '../_content/SupportReport';
import { nameOf, type TeamLine, whenOf } from '../_tickets/ticket-types';
import styles from './Staff.module.css';

const HOUR_MS = 3_600_000;
const minutesOf = (ms: number) => Math.max(1, Math.round(ms / 60_000));

/** The time to the first answer, counted in support hours (owner, 28/12/2026): it stands still at night and on Sunday. */
function Timer({ ticket, now, support }: { ticket: TeamLine; now: Date; support: SupportContact }) {
  const { messages, locale } = usePreferences();
  const { staffToday: t, supportReport: span } = messages;
  if (!ticket.dueAt) {
    const waits = ticket.status === 'WAITING';
    return (
      <span className={styles.timer}>
        <b className={waits ? styles.quiet : styles.turn}>{waits ? t.answered : t.turn}</b>
        <small>{waits ? t.waits : fill(t.wrote, { t: waitedText(ticket.askedAt, locale) })}</small>
      </span>
    );
  }
  const due = new Date(ticket.dueAt);
  const late = due <= now;
  const left = late ? supportTime(due, now, support) : supportTime(now, due, support);
  const part = late ? 1 : 1 - Math.min(1, left / (support.answer[ticket.priority] * HOUR_MS));
  const tone = late ? styles.over : left <= HOUR_MS ? styles.soon : styles.good;
  return (
    <span className={`${styles.timer} ${tone}`}>
      <b>{late && left < 60_000 ? messages.tickets.late : fill(late ? t.lateBy : t.left, { t: spanText(span, minutesOf(left)) })}</b>
      <small>{fill(t.by, { d: whenOf(ticket.dueAt) })}</small>
      <i aria-hidden="true">
        <i style={{ width: `${Math.round(part * 100)}%` }} />
      </i>
    </span>
  );
}

/** "My tickets + SLA timer" (P7 Dashboard; Phase 9.11): who waits for the first answer on top, then who wrote again. */
export function MyWork({ n, first }: { n: number; first: TeamLine[] }) {
  const { messages } = usePreferences();
  const { staffToday: t, support: s } = messages;
  const support = useSupport();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const clock = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(clock);
  }, []);
  const still = support !== null && !supportOpen(now, support) && first.some((l) => l.dueAt);
  return (
    <DashCard title={t.mine} sub={n > 0 ? t.mineSub : undefined} side={n > 0 ? <ViewAll href="/app/tickets?show=MINE" text={fill(t.allMine, { n })} label={`${t.mine}: ${fill(t.allMine, { n })}`} /> : null}>
      {n === 0 ? (
        <Nothing icon={SECTION_ICON.tickets} title={t.mineNone} sub={t.mineNoneSub} />
      ) : (
        <ul className={styles.rows}>
          {first.map((l) => (
            <li key={l.id}>
              <Link href={`/app/tickets/${l.id}`} prefetch={false} className={styles.row}>
                <span className={styles.face} aria-hidden="true">
                  {initials(nameOf(messages, l))}
                </span>
                <span className={styles.who}>
                  <b>{nameOf(messages, l)}</b>
                  <small>
                    {s.kinds[l.category]} · {fill(t.number, { n: l.number })}
                    {l.priority === 'URGENT' ? <em>{messages.tickets.priorities.URGENT}</em> : null}
                  </small>
                </span>
                {support ? <Timer ticket={l} now={now} support={support} /> : null}
              </Link>
            </li>
          ))}
        </ul>
      )}
      {still ? <p className={styles.note}>{t.still}</p> : null}
    </DashCard>
  );
}
