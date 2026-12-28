'use client';

import Link from 'next/link';
import { Icon } from '../../../components/icons';
import { useMessages } from '../../../components/PreferencesProvider';
import { SEARCH } from '../../../lib/page-icons';
import members from './Members.module.css';
import { startNewSearch } from './search-kept';
import styles from './Search.module.css';

/** Super Admin's Home: looks like the search box and opens the search page. */
export function SearchLink() {
  const t = useMessages().search;
  return (
    <Link href="/app/search" className={`${members.search} ${styles.homeBox}`} onClick={startNewSearch}>
      <Icon path={SEARCH} size={17} />
      {t.placeholder}
    </Link>
  );
}
