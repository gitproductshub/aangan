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
import { DIRECTORY_TABS, directoryPath, type DirectoryTab, peoplePath, type SitePage } from './site-links';
import type { SiteBrokers, SiteBuilders } from './site-types';
import { useAnswer } from './useAnswer';

/** Directory (Website-LOCKED.dc.html): builders (Phase 6.1) and brokers (Phase 5.1); vendors come with their panel (Part 8). */
export function DirectoryScreen({ tab, at, initial }: { tab: DirectoryTab; at: SitePage; initial: SiteBrokers | SiteBuilders | null }) {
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
      <div className={styles.dirList}>{tab === 'brokers' ? <Brokers at={at} initial={initial as SiteBrokers | null} /> : tab === 'builders' ? <Builders at={at} initial={initial as SiteBuilders | null} /> : <EmptyState title={`${t.dirTabs[which]}: ${common.comingSoon}`} sub={t.soonDir} />}</div>
    </div>
  );
}

function Brokers({ at, initial }: { at: SitePage; initial: SiteBrokers | null }) {
  const t = usePreferences().messages.site.brokers;
  return <People tab="brokers" at={at} initial={initial} words={t} line={(b) => ({ photo: b.photo, sub: [b.city, b.office], end: b.sold > 0 ? fill(t.sold, { n: b.sold }) : yearsText(b.years ?? 0, t) })} />;
}
function Builders({ at, initial }: { at: SitePage; initial: SiteBuilders | null }) {
  const { site, project } = usePreferences().messages;
  const t = site.builders;
  return <People tab="builders" at={at} initial={initial} words={t} line={(c) => ({ photo: c.logo, sub: [c.role === 'DEVELOPER' ? t.roles.DEVELOPER : null, c.city, c.projects > 1 ? fill(project.count, { n: c.projects }) : c.projects === 1 ? project.countOne : fill(t.since, { y: c.since })], end: c.rera ? t.verified : '' })} />;
}

interface Line {
  photo: string | null;
  sub: (string | null)[];
  end: string;
}
/** The cards of one tab, 20 at a time. */
function People<T extends { id: string; name: string }>({ tab, at, initial, words, line }: { tab: 'builders' | 'brokers'; at: SitePage; initial: { items: T[]; total: number } | null; words: { view: string; none: string; noneSub: string }; line: (of: T) => Line }) {
  const { common } = usePreferences().messages;
  const { data, failed, again } = useAnswer(initial, peoplePath(tab, at));
  if (!data) return failed ? <LoadFailed onRetry={again} /> : <SkeletonList rows={4} label={common.loading} />;
  if (data.items.length === 0) return <EmptyState title={words.none} sub={words.noneSub} />;
  const pages = Math.max(1, Math.ceil(data.total / PAGE_SIZE));
  const page = Math.min(at.page ?? 1, pages);
  const [first, last] = [data.items[0], data.items.at(-1)];
  return (
    <>
      <ul className={styles.people}>
        {data.items.map((one) => {
          const { photo, sub, end } = line(one);
          return (
            <li key={one.id}>
              <div className={styles.personTop}>
                <BrokerFace name={one.name} photo={photo} />
                <div>
                  <h2>{one.name}</h2>
                  <p>{sub.filter(Boolean).join(' · ')}</p>
                </div>
              </div>
              <hr />
              <div className={styles.personEnd}>
                {end ? <span>{end}</span> : <i />}
                <Link href={`/${tab}/${one.id}`} prefetch={false} aria-label={`${words.view}: ${one.name}`}>
                  {words.view}
                </Link>
              </div>
            </li>
          );
        })}
      </ul>
      {pages > 1 ? (
        <Pager
          page={page}
          pages={pages}
          before={page > 1 && first ? directoryPath(tab, page > 2 ? { page: page - 1, before: first.id } : {}) : null}
          after={page < pages && last ? directoryPath(tab, { page: page + 1, after: last.id }) : null}
        />
      ) : null}
    </>
  );
}
