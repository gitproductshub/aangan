import type { CustomerKind, CustomerMode, ListingPurpose } from '@aangan/validation';
import Link from 'next/link';
import { Icon, ICON } from '../../../components/icons';
import { useMessages } from '../../../components/PreferencesProvider';
import { HEART } from '../_find/Heart';
import { startFind } from '../_find/kept';
import styles from './Customer.module.css';
import { KIND_ICON, MODE_ICON } from './customer-types';

type Job = 'search' | 'saved' | 'need' | 'loan' | 'papers' | 'add' | 'mine' | 'asked' | 'searchRent' | 'addRent' | 'addFarm' | 'addWorks' | 'withBroker' | 'rentBroker' | 'forMe';
const SEARCH = 'M10 10m-7 0a7 7 0 1 0 14 0a7 7 0 1 0-14 0M21 21l-6-6';
const PLUS = 'M12 5v14M5 12h14';
const NOTE = 'M5 5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2zM9 8h6M9 12h6M9 16h3';
const BANK = 'M3 21h18M3 10h18M5 6l7-3l7 3M4 10v11M20 10v11M8 14v3M12 14v3M16 14v3';
const BUILDINGS = 'M3 21h18M5 21V7l8-4v18M19 21V11l-6-4';
export const TALK = 'M8 9h8M8 13h5M18 4a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3h-5l-5 3v-3H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3z';
export const HANDS = 'M9 7a3 3 0 1 0 6 0a3 3 0 1 0-6 0M3 21v-1a4 4 0 0 1 4-4h2l3 3l3-3h2a4 4 0 0 1 4 4v1';
const FRIEND = 'M5 7a4 4 0 1 0 8 0a4 4 0 1 0-8 0M3 21v-2a4 4 0 0 1 4-4h3M14 20l5.5-5.5a1.8 1.8 0 0 1 2.5 2.5L16.500 22.500H14z';
const JOBS: Record<Job, { icon: string; href: string; find?: ListingPurpose }> = {
  search: { icon: SEARCH, href: '/app/find', find: 'SELL' },
  saved: { icon: HEART, href: '/app/saved' },
  need: { icon: NOTE, href: '/app/requirements' },
  loan: { icon: BANK, href: '/app/loan' },
  papers: { icon: NOTE, href: '/app/papers' },
  add: { icon: PLUS, href: '/app/listings/add' },
  mine: { icon: BUILDINGS, href: '/app/listings' },
  asked: { icon: TALK, href: '/app/enquiries' },
  searchRent: { icon: SEARCH, href: '/app/find?for=RENT', find: 'RENT' },
  addRent: { icon: PLUS, href: '/app/listings/add?for=RENT' },
  addFarm: { icon: KIND_ICON.FARMER, href: '/app/listings/add' },
  addWorks: { icon: KIND_ICON.INDUSTRY, href: '/app/listings/add' },
  withBroker: { icon: HANDS, href: '/app/with-broker' },
  rentBroker: { icon: HANDS, href: '/app/with-broker' },
  forMe: { icon: FRIEND, href: '/app/add-for' },
};
const OF_MODE: Record<CustomerMode, Job[]> = {
  BUY: ['search', 'saved', 'need', 'loan'],
  SELL: ['add', 'mine', 'asked', 'withBroker', 'forMe'],
  RENT: ['searchRent', 'addRent', 'mine', 'asked', 'rentBroker', 'papers'],
};

/** A farmer and somebody with a factory first see their own way in (P5 Kisan Mode, Industry). */
const OWN: Partial<Record<CustomerKind, Job>> = { FARMER: 'addFarm', INDUSTRY: 'addWorks' };

/** What a customer does in this mode: one card, the main work first. */
export function ModeJobs({ mode, kinds }: { mode: CustomerMode; kinds: CustomerKind[] }) {
  const t = useMessages().customer;
  const [title, sub] = t.heroes[mode];
  const jobs = [...(mode === 'SELL' ? kinds.flatMap((k) => OWN[k] ?? []) : []), ...OF_MODE[mode]];
  return (
    <section className={styles.card} aria-label={title}>
      <div className={styles.hero}>
        <div className={styles.heroText}>
          <h2 className={styles.heroTitle}>{title}</h2>
          <p className={styles.heroSub}>{sub}</p>
        </div>
        <span className={styles.heroMark}>
          <Icon path={MODE_ICON[mode]} size={40} strokeWidth={1.5} />
        </span>
      </div>
      <ul className={styles.jobs}>
        {jobs.map((job) => {
          const { icon, href, find } = JOBS[job];
          const [name, hint] = t.jobs[job];
          return (
            <li key={job}>
              <Link href={href} className={styles.job} onClick={find && (() => startFind(find))}>
                <span className={styles.jobIcon}>
                  <Icon path={icon} size={21} strokeWidth={1.9} />
                </span>
                <span className={styles.jobText}>
                  <b>{name}</b>
                  <span>{hint}</span>
                </span>
                <Icon path={ICON.chevronRight} size={18} className={styles.go} />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
