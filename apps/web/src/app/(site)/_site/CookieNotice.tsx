'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Button } from '../../../components/Button';
import { useMessages } from '../../../components/PreferencesProvider';
import { NOTICE_COOKIE, savePreference } from '../../../lib/preferences';
import styles from './Site.module.css';

/** Aangan keeps only cookies that are needed (login, language, theme), so there is nothing to choose: one line and OK, once. */
export function CookieNotice() {
  const { site: t, common } = useMessages();
  const [seen, setSeen] = useState(false);
  if (seen) return null;
  return (
    <div className={styles.notice} role="region" aria-label={t.cookies} data-site-notice>
      <p>
        {t.cookies} <Link href="/privacy">{t.cookiesMore}</Link>
      </p>
      <Button
        size="md"
        onClick={() => {
          savePreference(NOTICE_COOKIE, '1');
          setSeen(true);
        }}
      >
        {common.ok}
      </Button>
    </div>
  );
}
