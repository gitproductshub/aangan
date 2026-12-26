import Link from 'next/link';
import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import styles from './List.module.css';

/** "Previous, page 2 of 5, Next" under a list of the website. `before`, `after`: the addresses; null = there is none. */
export function Pager({ page, pages, before, after }: { page: number; pages: number; before: string | null; after: string | null }) {
  const t = usePreferences().messages.site;
  const prev = (
    <>
      <Icon path={ICON.chevronLeft} size={16} strokeWidth={2.4} />
      {t.prev}
    </>
  );
  const next = (
    <>
      {t.next}
      <Icon path={ICON.chevronRight} size={16} strokeWidth={2.4} />
    </>
  );
  return (
    <nav aria-label={t.pages} className={styles.pager}>
      {before ? (
        <Link href={before} prefetch={false}>
          {prev}
        </Link>
      ) : (
        <button type="button" disabled>
          {prev}
        </button>
      )}
      <div>
        <p>{fill(t.pageOf, { a: page, b: pages })}</p>
        <span aria-hidden="true">
          <span style={{ width: `${Math.round((page / pages) * 100)}%` }} />
        </span>
      </div>
      {after ? (
        <Link href={after} prefetch={false}>
          {next}
        </Link>
      ) : (
        <button type="button" disabled>
          {next}
        </button>
      )}
    </nav>
  );
}
