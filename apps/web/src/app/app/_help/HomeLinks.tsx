import Link from 'next/link';
import { Icon, ICON } from '../../../components/icons';
import { useMessages } from '../../../components/PreferencesProvider';
import { PAPER } from '../../../lib/page-icons';
import styles from '../_agreement/Agreement.module.css';
import { useAgreementNumbers } from '../_agreement/useAgreementNumbers';
import home from '../_customer/Customer.module.css';
import { ASK } from '../_support/icon';

const ROWS = [
  { page: 'agreements', icon: PAPER },
  { page: 'plan', icon: 'M3 8a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3zM3 10h18M7 15h2' },
  { page: 'friends', icon: 'M5 7a4 4 0 1 0 8 0a4 4 0 1 0-8 0M3 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2M19 8v6M16 11h6' },
  { page: 'help', icon: ASK },
] as const;

/** On Home of a customer: agreements, plan, invite friends and help. */
export function HomeLinks() {
  const { help: t, agreement, support } = useMessages();
  const waiting = useAgreementNumbers();
  return (
    <nav className={home.card} aria-label={t.more}>
      <ul className={home.jobs}>
        {ROWS.map(({ page, icon }) => {
          const [name, hint] = page === 'agreements' ? agreement.pages.agreements : page === 'plan' ? t.plan : page === 'help' ? [support.title, support.sub] : t.pages[page];
          return (
            <li key={page}>
              <Link href={`/app/${page}`} className={home.job}>
                <span className={home.jobIcon}>
                  <Icon path={icon} size={21} strokeWidth={1.9} />
                </span>
                <span className={home.jobText}>
                  <b>{name}</b>
                  <span>{hint}</span>
                </span>
                {page === 'agreements' && waiting > 0 ? <span className={styles.count}>{waiting}</span> : null}
                <Icon path={ICON.chevronRight} size={18} className={home.go} />
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
