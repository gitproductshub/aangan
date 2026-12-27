'use client';

import Link from 'next/link';
import { CompanyHead } from '../../../components/company/CompanyHead';
import { EmptyState } from '../../../components/EmptyState';
import { Icon, ICON } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { DeveloperAsk } from '../../../components/project/DeveloperAsk';
import { ProjectTile } from '../../../components/project/ProjectTile';
import look from '../../../components/property/Look.module.css';
import { Tiles } from '../../../components/property/PropertyTile';
import { SkeletonList } from '../../../components/Skeleton';
import { rememberPage } from '../../app/_agreement/then';
import { ReraNumber } from '../../app/ReraNumber';
import broker from './Broker.module.css';
import styles from './Builder.module.css';
import property from './Property.module.css';
import site from './Site.module.css';
import { directoryPath } from './site-links';
import type { SiteBuilderPage } from './site-types';
import { useAnswer } from './useAnswer';

/** The account cannot work now, or there never was one. */
export function BuilderGone() {
  const t = usePreferences().messages.site.builders;
  return (
    <div className={`${site.wrap} ${site.page}`}>
      <h1 className="visually-hidden">{t.gone}</h1>
      <EmptyState
        title={t.gone}
        sub={t.goneSub}
        action={
          <Link href={directoryPath('builders')} className={site.soonGo}>
            {t.back}
          </Link>
        }
      />
    </div>
  );
}

/** A company for everybody (Phase 6.1): who, since when, RERA number. Never a number of a person. */
export function BuilderScreen({ id, initial }: { id: string; initial: SiteBuilderPage | null }) {
  const { messages } = usePreferences();
  const t = messages.site.builders;
  const { data: company, failed, gone, again } = useAnswer(initial, `/site/builders/${id}`);
  if (gone) return <BuilderGone />;
  if (!company) return <div className={`${site.wrap} ${site.page}`}>{failed ? <LoadFailed onRetry={again} /> : <SkeletonList rows={4} label={messages.common.loading} />}</div>;
  return (
    <div className={`${site.wrap} ${property.page}`}>
      <Link href={directoryPath('builders')} className={property.back} prefetch={false}>
        <Icon path={ICON.chevronLeft} size={16} strokeWidth={2.4} />
        {t.back}
      </Link>
      <article className={`${broker.card} ${styles.company}`} aria-labelledby="company">
        <CompanyHead role={company.role} name={company.name} city={company.city} logo={company.picture} banner={company.banner} verified={company.rera !== null} />
        <div className={styles.under} data-two={company.about ? true : undefined}>
          {company.about ? (
            <section className={styles.about} aria-label={t.about}>
              <h2>{t.about}</h2>
              <p>{company.about}</p>
            </section>
          ) : null}
          <dl className={broker.facts}>
            <div>
              <dt>{t.sinceName}</dt>
              <dd>{company.since}</dd>
            </div>
            {company.sold > 0 ? (
              <div>
                <dt>{t.sold}</dt>
                <dd>{company.sold}</dd>
              </div>
            ) : null}
            {company.rera ? (
              <div>
                <dt>{t.number}</dt>
                <dd>
                  <ReraNumber value={company.rera} />
                </dd>
              </div>
            ) : null}
            {company.address ? (
              <div>
                <dt>{t.address}</dt>
                <dd>{company.address}</dd>
              </div>
            ) : null}
          </dl>
        </div>
      </article>
      {company.role === 'DEVELOPER' ? <DeveloperAsk words={t.land} href={`/app/partner/${id}`} onClick={() => rememberPage(`/app/partner/${id}`)} /> : null}
      {company.list.length ? (
        <section aria-labelledby="projects">
          <h2 id="projects" className={look.similar}>
            {messages.project.others}
          </h2>
          <Tiles>
            {company.list.map((p) => (
              <li key={p.id}>
                <ProjectTile line={p} href={`/projects/${p.id}`} />
              </li>
            ))}
          </Tiles>
        </section>
      ) : null}
    </div>
  );
}
