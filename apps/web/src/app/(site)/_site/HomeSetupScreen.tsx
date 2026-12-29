'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Icon } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { HomeSetup, SETUP_ICON } from '../../../components/vendor/HomeSetup';
import setup from '../../../components/vendor/HomeSetup.module.css';
import { askText, SETUP_TAP } from '../../../components/vendor/setup-text';
import type { HomeSetupData } from '../../../components/vendor/setup-picks';
import { rememberTap } from '../../app/_agreement/then';
import styles from './Site.module.css';

/** The Home Setup Package for everybody: he chooses here; asking the shops needs the login, and then goes on by itself with what he chose. */
export function HomeSetupScreen({ city, initial }: { city?: string; initial: HomeSetupData | null }) {
  const { homeSetup: t } = usePreferences().messages;
  const router = useRouter();
  return (
    <div className={`${styles.wrap} ${styles.page}`}>
      <section className={`${styles.dir} ${styles.dirAlone}`} aria-labelledby="home-setup">
        <div className={styles.dirHead}>
          <span className={styles.dirMark}>
            <Icon path={SETUP_ICON.FURNITURE} size={28} strokeWidth={1.8} />
          </span>
          <div>
            <h1 id="home-setup">{t.title}</h1>
            <p>{t.sub}</p>
          </div>
        </div>
      </section>
      <HomeSetup
        city={city}
        initial={initial}
        onCity={(id) => router.replace(`/home-setup?city=${id}`, { scroll: false })}
        shopHref={(id) => `/vendors/${id}`}
        action={(shops) =>
          shops.length ? (
            <Link href="/app/home-setup" prefetch={false} className={setup.go} onClick={() => rememberTap(SETUP_TAP, 'number')}>
              {askText(shops.length, t)}
            </Link>
          ) : (
            <button type="button" className={setup.go} disabled>
              {t.pickFirst}
            </button>
          )
        }
      />
    </div>
  );
}
