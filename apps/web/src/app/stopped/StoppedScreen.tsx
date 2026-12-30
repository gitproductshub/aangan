'use client';

import Link from 'next/link';
import { Brand } from '../../components/Brand';
import { LanguageSwitch } from '../../components/LanguageSwitch';
import { usePreferences } from '../../components/PreferencesProvider';
import { ThemeToggle } from '../../components/ThemeToggle';
import { ContactActions } from '../app/ContactActions';
import styles from '../lock/Lock.module.css';

/** What it means, whom to ask, and one more try. */
export function StoppedScreen({ care }: { care: boolean }) {
  const { messages } = usePreferences();
  const t = messages.stopped;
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
        <div className={styles.card}>
          <h1 className={styles.title}>{care ? t.soon[0] : t.title}</h1>
          <p className={styles.sub}>{care ? t.soon[1] : t.sub}</p>
          <ContactActions />
          <Link href="/" prefetch={false} className={styles.back}>
            {t.again}
          </Link>
        </div>
      </main>
    </div>
  );
}
