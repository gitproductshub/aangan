'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useCallback } from 'react';
import { IconButton } from '../../components/IconButton';
import { ICON } from '../../components/icons';
import { useMessages } from '../../components/PreferencesProvider';
import { goBack } from '../../lib/page-before';
import styles from './Shell.module.css';

/** Left of the title on every page of every panel except Home (owner rule 25/12/2026). A new page needs nothing for it, and never a "back" link of its own. */
export function BackArrow() {
  const router = useRouter();
  const pathname = usePathname();
  const label = useMessages().common.goBack;
  const open = useCallback((path: string) => router.replace(path), [router]);
  return pathname === '/app' ? null : <IconButton size={44} icon={ICON.chevronLeft} label={label} className={styles.goBack} onClick={() => goBack(pathname, open)} />;
}
