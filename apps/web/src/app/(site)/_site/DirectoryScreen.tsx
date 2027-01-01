'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { PAGE_SIZE } from '@aangan/validation';
import { BrokerFace } from '../../../components/broker/BrokerFace';
import { yearsText } from '../../../components/broker/broker-text';
import { Badge } from '../../../components/Chip';
import { EmptyState } from '../../../components/EmptyState';
import { Icon, ICON } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SelectBox } from '../../../components/SelectBox';
import { SkeletonList } from '../../../components/Skeleton';
import { ShopMarks } from '../../../components/vendor/ShopMarks';
import { fill } from '../../../i18n/config';
import { nameIn } from '../../app/_property/property-types';
import { Pager } from './Pager';
import styles from './Site.module.css';
import { SITE_ICON } from './site-icons';
import { DIRECTORY_TABS, directoryPath, type DirectoryTab, peoplePath, type SitePage, type VendorFilter } from './site-links';
import type { SiteBrokers, SiteBuilders, SitePlace, SiteVendors } from './site-types';
import { useAnswer } from './useAnswer';
import { usePlaces } from './usePlaces';

const HOME = 'M4 11l8-7l8 7v9H4zM9.500 20v-6h5v6';

/** Directory (Website-LOCKED.dc.html): builders (Phase 6.1), brokers (Phase 5.1) and vendors with kind of work and city (Phase 8.1). */
export function DirectoryScreen({ tab, at, filter, initial }: { tab: DirectoryTab; at: SitePage; filter: VendorFilter; initial: SiteBrokers | SiteBuilders | SiteVendors | null }) {
  const { site: t, homeSetup } = usePreferences().messages;
  const router = useRouter();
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
      {tab === 'vendors' ? (
        <>
          <Link href={filter.city ? `/home-setup?city=${filter.city}` : '/home-setup'} prefetch={false} className={styles.dirSetup}>
            <span className={styles.dirMark}>
              <Icon path={HOME} size={24} strokeWidth={1.8} />
            </span>
            <span>
              <b>{homeSetup.title}</b>
              <span>{homeSetup.sub}</span>
            </span>
            <Icon path={ICON.chevronRight} size={18} strokeWidth={2.2} />
          </Link>
          <VendorFilters filter={filter} kinds={(initial as SiteVendors | null)?.categories} />
        </>
      ) : null}
      <div className={styles.dirList}>{tab === 'brokers' ? <Brokers at={at} initial={initial as SiteBrokers | null} /> : tab === 'builders' ? <Builders at={at} initial={initial as SiteBuilders | null} /> : <Vendors at={at} filter={filter} initial={initial as SiteVendors | null} />}</div>
    </div>
  );
}

function Brokers({ at, initial }: { at: SitePage; initial: SiteBrokers | null }) {
  const { brokers: t, first } = usePreferences().messages.site;
  return <People tab="brokers" at={at} initial={initial} words={t} line={(b) => ({ photo: b.photo, sub: [b.city, b.office], end: b.sold > 0 ? fill(t.sold, { n: b.sold }) : yearsText(b.years ?? 0, t), marks: b.featured ? <Badge tone="info">{first[1]}</Badge> : null })} />;
}
function Builders({ at, initial }: { at: SitePage; initial: SiteBuilders | null }) {
  const { site, project } = usePreferences().messages;
  const t = site.builders;
  return <People tab="builders" at={at} initial={initial} words={t} line={(c) => ({ photo: c.logo, sub: [c.role === 'DEVELOPER' ? t.roles.DEVELOPER : null, c.city, c.projects > 1 ? fill(project.count, { n: c.projects }) : c.projects === 1 ? project.countOne : fill(t.since, { y: c.since })], end: c.rera ? t.verified : '' })} />;
}
/** The choice changes the address, so Back, a reload and a shared link show the same. */
function VendorFilters({ filter, kinds: known }: { filter: VendorFilter; kinds: SitePlace[] | undefined }) {
  const { messages, locale } = usePreferences();
  const t = messages.site.vendors;
  const router = useRouter();
  const cities = usePlaces();
  const { data } = useAnswer<Pick<SiteVendors, 'categories'>>(known ? { categories: known } : null, peoplePath('vendors', {}, filter));
  const one = (key: keyof VendorFilter, label: string, all: string, list: SitePlace[]) => {
    const options = [{ value: '', label: all }, ...list.map((p) => ({ value: p.id, label: nameIn(p, locale) }))];
    return <SelectBox label={label} value={filter[key] ?? ''} text={options.find((o) => o.value === filter[key])?.label ?? all} options={options} onChange={(value) => router.replace(directoryPath('vendors', {}, { ...filter, [key]: value || undefined }), { scroll: false })} className={styles.dirSelect} />;
  };
  return (
    <div className={styles.dirFilters}>
      {one('kind', t.kind, t.allKinds, data?.categories ?? [])}
      {one('city', t.city, t.allCities, cities)}
    </div>
  );
}
function Vendors({ at, filter, initial }: { at: SitePage; filter: VendorFilter; initial: SiteVendors | null }) {
  const { messages, locale } = usePreferences();
  const t = messages.site.vendors;
  const chosen = !!(filter.kind || filter.city);
  const words = chosen ? { view: t.view, none: t.noneFound, noneSub: t.noneFoundSub, all: t.showAll } : t;
  return <People tab="vendors" at={at} filter={filter} initial={initial} words={words} line={(s) => ({ photo: s.photo, sub: s.categories.map((c) => nameIn(c, locale)), end: s.city ?? '', marks: <ShopMarks featured={s.featured} verified={s.verified} rating={s.rating} /> })} />;
}

interface Line {
  photo: string | null;
  sub: (string | null)[];
  end: string;
  /** "Verified" and stars of a shop (Phase 8.4). */
  marks?: ReactNode;
}
/** The cards of one tab, 20 at a time. */
function People<T extends { id: string; name: string }>({ tab, at, filter, initial, words, line }: { tab: DirectoryTab; at: SitePage; filter?: VendorFilter; initial: { items: T[]; total: number } | null; words: { view: string; none: string; noneSub: string; all?: string }; line: (of: T) => Line }) {
  const { common } = usePreferences().messages;
  const { data, failed, again } = useAnswer(initial, peoplePath(tab, at, filter));
  if (!data) return failed ? <LoadFailed onRetry={again} /> : <SkeletonList rows={4} label={common.loading} />;
  if (data.items.length === 0) {
    const all = words.all ? (
      <Link href={directoryPath(tab)} replace scroll={false} className={styles.soonGo}>
        {words.all}
      </Link>
    ) : undefined;
    return <EmptyState title={words.none} sub={words.noneSub} action={all} />;
  }
  const pages = Math.max(1, Math.ceil(data.total / PAGE_SIZE));
  const page = Math.min(at.page ?? 1, pages);
  const [first, last] = [data.items[0], data.items.at(-1)];
  return (
    <>
      <ul className={styles.people}>
        {data.items.map((one) => {
          const { photo, sub, end, marks } = line(one);
          return (
            <li key={one.id}>
              <div className={styles.personTop}>
                <BrokerFace name={one.name} photo={photo} />
                <div>
                  <h2>{one.name}</h2>
                  <p>{sub.filter(Boolean).join(' · ')}</p>
                  {marks}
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
          before={page > 1 && first ? directoryPath(tab, page > 2 ? { page: page - 1, before: first.id } : {}, filter) : null}
          after={page < pages && last ? directoryPath(tab, { page: page + 1, after: last.id }, filter) : null}
        />
      ) : null}
    </>
  );
}
