import type { CustomerMode } from '@aangan/validation';
import { usePreferences } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import { HEART, TALK } from '../../../lib/page-icons';
import members from '../_admin/Members.module.css';
import { CLOCK } from '../_admin/MembersTop';
import { StatCard } from '../_admin/StatCard';
import { startFind } from '../_find/kept';
import { FORM_ICON, type MySummary, nameIn } from '../_property/property-types';
import styles from './Customer.module.css';
import type { Board } from './useBoard';

const SPARK = 'M12 3l2.2 5.8L20 11l-5.800 2.200L12 19l-2.200-5.800L4 11l5.800-2.200z';
const PLUS = 'M12 5v14M5 12h14';
const NOTE = 'M5 5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2zM9 8h6M9 12h6M9 16h3';

interface Card {
  tone: 'info' | 'ok' | 'warn';
  icon: string;
  label: string;
  value: number | undefined;
  sub?: string;
  /** Something waits for the member. */
  waits?: boolean;
  href: string;
  onClick?: () => void;
}

/** The four numbers of this mode: a tap opens what is behind them. Only what is built, only real numbers (owner rule 22 Dec). */
export function BoardNumbers({ mode, board: b, summary }: { mode: CustomerMode; board: Board | null; summary: MySummary | null }) {
  const { messages, locale } = usePreferences();
  const t = messages.customer.board;
  const where = b?.city ? fill(t.week, { c: nameIn(b.city, locale) }) : t.weekAll;
  const fresh = (purpose: 'SELL' | 'RENT'): Card => ({ tone: 'info', icon: SPARK, label: purpose === 'RENT' ? t.newRent : t.newSale, value: b?.fresh[purpose], sub: where, href: purpose === 'RENT' ? '/app/find?for=RENT' : '/app/find', onClick: () => startFind(purpose) });
  const mine = (purpose: 'SELL' | 'RENT'): Card => {
    const waiting = b?.mine[purpose].waiting;
    return { tone: 'ok', icon: FORM_ICON.OTHER, label: purpose === 'RENT' ? t.liveRent : t.liveSale, value: b?.mine[purpose].live, sub: waiting && purpose === 'RENT' ? fill(t.inCheck, { n: waiting }) : t.seen, href: '/app/listings' };
  };
  const enquiries: Card = { tone: b?.waiting.in ? 'warn' : 'info', icon: TALK, label: t.enquiries, value: b?.waiting.in, sub: b?.waiting.in ? t.answer : t.allAnswered, waits: Boolean(b?.waiting.in), href: '/app/enquiries' };
  const saved: Card = { tone: 'info', icon: HEART, label: t.saved, value: b?.saved, sub: t.savedSub, href: '/app/saved' };
  const cards: Record<CustomerMode, Card[]> = {
    BUY: [
      fresh('SELL'),
      saved,
      { tone: 'ok', icon: NOTE, label: t.fits, value: b?.needs.fits, sub: b?.needs.open ? fill(t.needs, { n: b.needs.open }) : t.noNeeds, href: b && b.needs.open === 0 ? '/app/requirements/add' : '/app/requirements' },
      { tone: b?.waiting.out ? 'warn' : 'info', icon: TALK, label: t.asked, value: b?.asked, sub: b?.waiting.out ? fill(t.waits, { n: b.waiting.out }) : t.askedSub, waits: Boolean(b?.waiting.out), href: '/app/enquiries?side=out' },
    ],
    SELL: [
      mine('SELL'),
      enquiries,
      { tone: 'warn', icon: CLOCK, label: t.checking, value: b?.mine.SELL.waiting, sub: t.checkingSub, href: '/app/listings' },
      { tone: 'info', icon: PLUS, label: t.free, value: summary?.most ? Math.max(0, summary.most - summary.used) : undefined, sub: summary?.most ? fill(t.freeOf, { m: summary.most }) : '', href: '/app/listings/add' },
    ],
    RENT: [fresh('RENT'), mine('RENT'), enquiries, saved],
  };
  return (
    <section className={`${members.stats} ${styles.numbers}`} aria-label={t.title}>
      {cards[mode].map(({ tone, waits, ...card }) => (
        <StatCard key={card.label} {...card} tone={members[tone]} subTone={waits ? members.warnText : undefined} />
      ))}
    </section>
  );
}
