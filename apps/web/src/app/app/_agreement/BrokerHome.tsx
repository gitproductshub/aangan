'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { Icon, ICON } from '../../../components/icons';
import { useMessages } from '../../../components/PreferencesProvider';
import { ADD_ICON, SECTION_ICON } from '../../../lib/panel-nav';
import { Board } from '../_board/Board';
import board from '../_board/Board.module.css';
import home from '../_customer/Customer.module.css';
import { HANDS, TALK } from '../_customer/ModeJobs';
import { DayCard } from '../_customers/DayCard';
import { useBookNumber } from '../_customers/useBookNumber';
import { useEnquiryNumbers } from '../_enquiry/useEnquiryNumbers';
import { AddText } from '../_admin/ControlTable';
import control from '../_admin/ControlTable.module.css';
import { BILL } from '../_help/MyPlan';
import { Drafts } from '../_property/Drafts';
import { FORM_ICON } from '../_property/property-types';
import { StillThere, useMySummary } from '../_property/StillThere';
import styles from './Agreement.module.css';
import { PAPER } from './AgreementsScreen';
import { takeThen } from './then';
import { useAgreementNumbers } from './useAgreementNumbers';

const DIARY = 'M6 4h11a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM9 4v16M13 8h2M13 12h2';
const NETWORK = 'M12 9a3 3 0 1 0 0-6a3 3 0 0 0 0 6zM5 21a2.5 2.5 0 1 0 0-5a2.5 2.5 0 0 0 0 5zM19 21a2.5 2.5 0 1 0 0-5a2.5 2.5 0 0 0 0 5zM10.6 8.6L6.4 16.3M13.4 8.6l4.2 7.7M7.5 18.5h9';
const FACE = 'M8 7a4 4 0 1 0 8 0a4 4 0 0 0-8 0M6 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2';

const REPORT = 'M4 20h16M7 20v-7M12 20V5M17 20v-10';

/** Home of a broker: his dashboard as in the locked Panel-UI (Phase 5.9), then what waits for him today, then every page of his panel. */
export function BrokerHome() {
  const messages = useMessages();
  const t = messages.agreement;
  const waiting = useAgreementNumbers();
  const asked = useEnquiryNumbers(true)?.in ?? 0;
  const { today, notes } = useBookNumber(true);
  const { summary, reload } = useMySummary();
  const router = useRouter();
  // A link that came by WhatsApp was opened before the login.
  useEffect(() => {
    const then = takeThen();
    if (then) router.replace(then);
  }, [router]);
  const rows = [
    ['/app/customers', SECTION_ICON.customers, messages.panel.title.customers, messages.book.homeHint, today],
    ['/app/deals', ADD_ICON.deal, messages.deal.title, messages.deal.homeHint, 0],
    ['/app/diary', DIARY, messages.diary.title, messages.diary.homeHint, notes],
    ['/app/listings', FORM_ICON.HOME, ...t.home.listings, 0],
    ['/app/network', NETWORK, messages.network.title, messages.network.homeHint, 0],
    ['/app/with-broker', HANDS, t.b2b.page[0], t.b2b.homeHint, 0],
    ['/app/given', FORM_ICON.HOME, ...t.pages.given, 0],
    ['/app/agreements', PAPER, ...t.pages.agreements, waiting],
    ['/app/enquiries', TALK, ...t.home.enquiries, asked],
    ['/app/profile', FACE, messages.brokerProfile.title, messages.brokerProfile.homeHint, 0],
    ['/app/friends', ADD_ICON.customer, ...messages.help.friendsOfBroker.page, 0],
    ['/app/reports', REPORT, messages.brokerReport.title, messages.brokerReport.homeHint, 0],
    ['/app/plan', BILL, messages.brokerPlan.title, messages.brokerPlan.homeHint, 0],
  ] as [string, string, string, string, number][];
  return (
    <div className={home.page}>
      <Board />
      <DayCard />
      <StillThere summary={summary} reload={reload} />
      <Drafts summary={summary} reload={reload} />
      <section className={home.card} aria-label={t.home.title}>
        <div className={home.hero}>
          <div className={home.heroText}>
            <h2 className={home.heroTitle}>{t.home.title}</h2>
            <p className={home.heroSub}>{t.home.sub}</p>
          </div>
          <Link href="/app/listings/add" className={control.add}>
            <AddText text={messages.property.add} />
          </Link>
        </div>
        <ul className={`${home.jobs} ${board.work}`}>
          {rows.map(([href, icon, name, hint, n]) => (
            <li key={href}>
              <Link href={href} className={home.job}>
                <span className={home.jobIcon}>
                  <Icon path={icon} size={21} strokeWidth={1.9} />
                </span>
                <span className={home.jobText}>
                  <b>{name}</b>
                  <span>{hint}</span>
                </span>
                {n > 0 ? <span className={styles.count}>{n}</span> : null}
                <Icon path={ICON.chevronRight} size={18} className={home.go} />
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
