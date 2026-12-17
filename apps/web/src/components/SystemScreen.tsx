'use client';

import Link from 'next/link';
import { Brand } from './Brand';
import { Button } from './Button';
import { EmptyState } from './EmptyState';
import { LanguageSwitch } from './LanguageSwitch';
import { usePreferences } from './PreferencesProvider';
import { ThemeToggle } from './ThemeToggle';
import styles from './SystemScreen.module.css';

/** 404 (page not found) and "something went wrong": the same look as the other screens, plain words, one big button. */
export function SystemScreen({ kind, errorId, onRetry }: { kind: 'notFound' | 'error'; errorId?: string; onRetry?: () => void }) {
  const t = usePreferences().messages.system;
  return (
    <div className={styles.root} data-surface="panel">
      <header className={styles.header}>
        <Brand />
        <div className={styles.headerRight}>
          <LanguageSwitch />
          <ThemeToggle />
        </div>
      </header>
      <main className={styles.main}>
        <EmptyState
          title={kind === 'notFound' ? t.notFoundTitle : t.errorTitle}
          sub={kind === 'notFound' ? t.notFoundSub : t.errorSub}
          action={
            kind === 'notFound' ? (
              <Link href="/" className={styles.link}>
                <Button>{t.goHome}</Button>
              </Link>
            ) : (
              <Button onClick={onRetry}>{t.tryAgain}</Button>
            )
          }
        />
        {errorId ? <p className={styles.id} style={{ textAlign: 'center' }}>{`${t.errorId}: ${errorId}`}</p> : null}
      </main>
    </div>
  );
}
