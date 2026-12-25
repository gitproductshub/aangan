import Link from 'next/link';
import { Icon, ICON } from '../../../components/icons';
import { useMessages } from '../../../components/PreferencesProvider';
import home from '../_customer/Customer.module.css';

const ROWS = [
  { page: 'plan', icon: 'M3 8a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3zM3 10h18M7 15h2' },
  { page: 'friends', icon: 'M5 7a4 4 0 1 0 8 0a4 4 0 1 0-8 0M3 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2M19 8v6M16 11h6' },
  { page: 'help', icon: 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M12 17v.01M12 13.5a1.5 1.5 0 0 1 1-1.5a2.6 2.6 0 1 0-3-4' },
] as const;

/** On Home of a customer: plan, invite friends and help. */
export function HomeLinks() {
  const t = useMessages().help;
  return (
    <nav className={home.card} aria-label={t.more}>
      <ul className={home.jobs}>
        {ROWS.map(({ page, icon }) => {
          const [name, hint] = page === 'plan' ? t.plan : t.pages[page];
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
                <Icon path={ICON.chevronRight} size={18} className={home.go} />
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
