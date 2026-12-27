'use client';

import { PAGE_SIZE, PROJECT_TYPES, type ProjectType } from '@aangan/validation';
import { useRouter } from 'next/navigation';
import { EmptyState } from '../../../components/EmptyState';
import { Icon } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { KIND_ICON } from '../../../components/project/project-look';
import { ProjectTile } from '../../../components/project/ProjectTile';
import { Tiles } from '../../../components/property/PropertyTile';
import { SkeletonList } from '../../../components/Skeleton';
import { Pager } from './Pager';
import styles from './Site.module.css';
import { type SitePage, townPath, townsPath } from './site-links';
import type { SiteTowns } from './site-types';
import town from './Town.module.css';
import { useAnswer } from './useAnswer';

/** "Township and plotting" (P1 "Land / Township listing"; Phase 7.4): what developers build, with their type to tap. */
export function TownScreen({ type, at, initial }: { type: ProjectType | undefined; at: SitePage; initial: SiteTowns | null }) {
  const { site, project, common } = usePreferences().messages;
  const t = site.town;
  const router = useRouter();
  const { data, failed, again } = useAnswer(initial, townsPath(type, at));
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / PAGE_SIZE));
  const page = Math.min(at.page ?? 1, pages);
  const [first, last] = [data?.items[0], data?.items.at(-1)];
  return (
    <div className={`${styles.wrap} ${styles.page}`}>
      <section className={styles.dir} aria-labelledby="town">
        <div className={styles.dirHead}>
          <span className={styles.dirMark}>
            <Icon path={KIND_ICON.PLOT} size={28} strokeWidth={1.9} />
          </span>
          <div>
            <h1 id="town">{t.title}</h1>
            <p>{t.sub}</p>
          </div>
        </div>
        <div role="group" aria-label={t.title} className={town.types}>
          {[undefined, ...PROJECT_TYPES].map((one) => (
            <button key={one ?? 'all'} type="button" aria-pressed={type === one} onClick={() => router.replace(townPath(one), { scroll: false })}>
              {one ? project.types[one] : t.all}
            </button>
          ))}
        </div>
      </section>
      <div className={styles.dirList}>
        {!data ? (
          failed ? (
            <LoadFailed onRetry={again} />
          ) : (
            <SkeletonList rows={4} label={common.loading} />
          )
        ) : data.items.length ? (
          <Tiles>
            {data.items.map((p) => (
              <li key={p.id}>
                <ProjectTile line={p} href={`/projects/${p.id}`} />
              </li>
            ))}
          </Tiles>
        ) : (
          <EmptyState title={t.none} sub={t.noneSub} />
        )}
        {pages > 1 ? (
          <Pager
            page={page}
            pages={pages}
            before={page > 1 && first ? townPath(type, page > 2 ? { page: page - 1, before: first.id } : {}) : null}
            after={page < pages && last ? townPath(type, { page: page + 1, after: last.id }) : null}
          />
        ) : null}
      </div>
    </div>
  );
}
