import type { CustomerMode } from '@aangan/validation';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Badge } from '../../../components/Chip';
import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import { dateText } from '../../../lib/date';
import { type EnquiryLine, STATE_TONE, VISIT_TONE, visitText, whatOf } from '../_enquiry/enquiry-types';
import enquiry from '../_enquiry/Enquiry.module.css';
import find from '../_find/Find.module.css';
import { FoundCard } from '../_find/FoundCard';
import { startFind } from '../_find/kept';
import { nameIn } from '../_property/property-types';
import { Picture } from '../_property/Preview';
import styles from './Customer.module.css';
import type { Board } from './useBoard';

function Part({ title, all, onAll, children }: { title: string; all: string; onAll?: () => void; children: ReactNode }) {
  const t = usePreferences().messages.customer.board;
  return (
    <div className={styles.partHead}>
      <h2>{title}</h2>
      <Link href={all} onClick={onAll} aria-label={`${t.all}: ${title}`}>
        {t.all}
        <Icon path={ICON.chevronRight} size={15} strokeWidth={2.4} />
      </Link>
      {children}
    </div>
  );
}

/** The next visits, of what I look at and of what is mine; and who asked last. Each one opens its enquiry. Nothing there = no card. */
export function BoardPeople({ mode, board }: { mode: CustomerMode; board: Board | null }) {
  const { messages, locale } = usePreferences();
  const t = messages.customer.board;
  const e = messages.enquiry;
  if (!board) return null;
  const line = (l: EnquiryLine, when: string, badge: ReactNode) => (
    <li key={l.id}>
      <Link href={`/app/enquiries/${l.id}`} className={enquiry.line}>
        <span className={enquiry.shot} aria-hidden="true">
          <Picture listing={l.property ?? { typeId: null, form: null, cover: null }} />
        </span>
        <span className={enquiry.lineText}>
          <span className={enquiry.lineTop}>
            <b>{l.name ?? e.away}</b>
            {badge}
          </span>
          <span className={enquiry.lineSub}>{when}</span>
          <span className={enquiry.lineSub}>{l.property ? whatOf(l.property, messages, locale) : e.noProperty}</span>
        </span>
        <Icon path={ICON.chevronRight} size={18} className={enquiry.go} />
      </Link>
    </li>
  );
  const latest = mode === 'BUY' ? [] : board.latest;
  return (
    <>
      {board.visits.length > 0 ? (
        <section className={styles.card} aria-label={t.visits}>
          <Part title={t.visits} all={board.visits[0]?.side === 'out' ? '/app/enquiries?side=out' : '/app/enquiries'}>
            <ul className={enquiry.lines}>{board.visits.map((v) => (v.visit ? line(v, visitText(v.visit.at), <Badge tone={VISIT_TONE[v.visit.state]}>{e.visit.chip[v.visit.state]}</Badge>) : null))}</ul>
          </Part>
        </section>
      ) : null}
      {latest.length > 0 ? (
        <section className={styles.card} aria-label={t.latest}>
          <Part title={t.latest} all="/app/enquiries">
            <ul className={enquiry.lines}>{latest.map((l) => line(l, dateText(l.at), l.fresh ? <Badge tone="warn">{e.fresh}</Badge> : l.status ? <Badge tone={STATE_TONE[l.status]}>{e.states[l.status]}</Badge> : null))}</ul>
          </Part>
        </section>
      ) : null}
    </>
  );
}

/** The newest properties in the member's city, to buy or on rent. */
export function BoardNewest({ mode, board }: { mode: CustomerMode; board: Board | null }) {
  const { messages, locale } = usePreferences();
  const t = messages.customer.board;
  const purpose = mode === 'RENT' ? 'RENT' : 'SELL';
  const items = mode === 'SELL' ? [] : (board?.newest[purpose] ?? []);
  if (!board || items.length === 0) return null;
  const title = board.city ? fill(t.newIn, { c: nameIn(board.city, locale) }) : t.newAll;
  return (
    <section aria-label={title} className={styles.newest}>
      <Part title={title} all={purpose === 'RENT' ? '/app/find?for=RENT' : '/app/find'} onAll={() => startFind(purpose)}>
        <ul className={`${find.cards} ${find.likes}`}>
          {items.map((l) => (
            <FoundCard key={l.id} listing={l} />
          ))}
        </ul>
      </Part>
    </section>
  );
}
