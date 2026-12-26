'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { PAGE_SIZE } from '@aangan/validation';
import { BrokerFace } from '../../../components/broker/BrokerFace';
import { yearsText } from '../../../components/broker/broker-text';
import { EmptyState } from '../../../components/EmptyState';
import { Icon } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { fill } from '../../../i18n/config';
import { Pager } from './Pager';
import styles from './Site.module.css';
import { SITE_ICON } from './site-icons';
import { brokersPath, DIRECTORY_TABS, directoryPath, type DirectoryTab, type SitePage } from './site-links';
import type { SiteBrokers } from './site-types';
import { useAnswer } from './useAnswer';

/** Directory (Website-LOCKED.dc.html): the brokers (Phase 5.1); builders and vendors come with their panels (Parts 6 and 8). */
export function DirectoryScreen({ tab, at, initial }: { tab: DirectoryTab; at: SitePage; initial: SiteBrokers | null }) {
  const { site: t, common } = usePreferences().messages;
  const router = useRouter();
  const which = DIRECTORY_TABS.indexOf(tab);
  return (
    <div className={`${styles.wrap} ${styles.page}`}>
      <section className={styles.dir} aria-labelledby="directory">
        <div className={styles.dirHead}>
          <span className={styles.dirMark}>
            <Icon path={SITE_ICON.building} size={28} strokeWidth={1.9} />
          </span>
          <div>
            <h1 id="directory">{t.dirTitle}</h1>
            <p>{t.dirSub}</p>
          </div>
        </div>
        <div className={styles.dirTabs}>
          <div role="group" aria-label={t.dirTitle} className={styles.segment}>
            {DIRECTORY_TABS.map((name, i) => (
              <button key={name} type="button" aria-pressed={tab === name} onClick={() => router.replace(directoryPath(name), { scroll: false })}>
                {t.dirTabs[i]}
              </button>
            ))}
          </div>
        </div>
      </section>
      <div className={styles.dirList}>{tab === 'brokers' ? <Brokers at={at} initial={initial} /> : <EmptyState title={`${t.dirTabs[which]}: ${common.comingSoon}`} sub={t.soonDir} />}</div>
    </div>
  );
}

function Brokers({ at, initial }: { at: SitePage; initial: SiteBrokers | null }) {
  const { site, common } = usePreferences().messages;
  const t = site.brokers;
  const { data, failed, again } = useAnswer(initial, brokersPath(at));
  if (!data) return failed ? <LoadFailed onRetry={again} /> : <SkeletonList rows={4} label={common.loading} />;
  if (data.items.length === 0) return <EmptyState title={t.none} sub={t.noneSub} />;
  const pages = Math.max(1, Math.ceil(data.total / PAGE_SIZE));
  const page = Math.min(at.page ?? 1, pages);
  const [first, last] = [data.items[0], data.items.at(-1)];
  return (
    <>
      <ul className={styles.people}>
        {data.items.map((b) => (
          <li key={b.id}>
            <div className={styles.personTop}>
              <BrokerFace name={b.name} photo={b.photo} />
              <div>
                <h2>{b.name}</h2>
                <p>{[b.city, b.office].filter(Boolean).join(' · ')}</p>
              </div>
            </div>
            <hr />
            <div className={styles.personEnd}>
              <span>{b.sold > 0 ? fill(t.sold, { n: b.sold }) : yearsText(b.years ?? 0, t)}</span>
              <Link href={`/brokers/${b.id}`} prefetch={false} aria-label={`${t.view}: ${b.name}`}>
                {t.view}
              </Link>
            </div>
          </li>
        ))}
      </ul>
      {pages > 1 ? (
        <Pager
          page={page}
          pages={pages}
          before={page > 1 && first ? directoryPath('brokers', page > 2 ? { page: page - 1, before: first.id } : {}) : null}
          after={page < pages && last ? directoryPath('brokers', { page: page + 1, after: last.id }) : null}
        />
      ) : null}
    </>
  );
}
