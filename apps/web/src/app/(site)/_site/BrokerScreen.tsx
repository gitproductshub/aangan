'use client';

import Link from 'next/link';
import { BrokerFace } from '../../../components/broker/BrokerFace';
import { yearsText } from '../../../components/broker/broker-text';
import { EmptyState } from '../../../components/EmptyState';
import { Icon, ICON } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { nameIn } from '../../app/_property/property-types';
import styles from './Broker.module.css';
import property from './Property.module.css';
import site from './Site.module.css';
import { SITE_ICON } from './site-icons';
import { directoryPath } from './site-links';
import type { SiteBrokerPage } from './site-types';
import { useAnswer } from './useAnswer';

/** The account cannot work now, or there never was one. */
export function BrokerGone() {
  const t = usePreferences().messages.site.brokers;
  return (
    <div className={`${site.wrap} ${site.page}`}>
      <h1 className="visually-hidden">{t.gone}</h1>
      <EmptyState
        title={t.gone}
        sub={t.goneSub}
        action={
          <Link href={directoryPath('brokers')} className={site.soonGo}>
            {t.back}
          </Link>
        }
      />
    </div>
  );
}

/** A broker for everybody: who, since when, where, how much was sold. Never a number: that opens when an owner and the broker agreed (V4). */
export function BrokerScreen({ id, initial, loggedIn }: { id: string; initial: SiteBrokerPage | null; loggedIn: boolean }) {
  const { messages, locale } = usePreferences();
  const t = messages.site.brokers;
  const { data: broker, failed, gone, again } = useAnswer(initial, `/site/brokers/${id}`);
  if (gone) return <BrokerGone />;
  if (!broker) return <div className={`${site.wrap} ${site.page}`}>{failed ? <LoadFailed onRetry={again} /> : <SkeletonList rows={4} label={messages.common.loading} />}</div>;
  return (
    <div className={`${site.wrap} ${property.page}`}>
      <Link href={directoryPath('brokers')} className={property.back} prefetch={false}>
        <Icon path={ICON.chevronLeft} size={16} strokeWidth={2.4} />
        {t.back}
      </Link>
      <div className={`${property.under} ${styles.split}`}>
        <article className={styles.card} aria-labelledby="broker">
          <div className={styles.who}>
            <BrokerFace name={broker.name} photo={broker.picture} className={styles.face} />
            <div>
              <span className={styles.role}>{t.role}</span>
              <h1 id="broker">{broker.name}</h1>
              {broker.city ? (
                <p>
                  <Icon path={SITE_ICON.pin} size={16} />
                  {broker.city}
                </p>
              ) : null}
            </div>
          </div>
          <dl className={styles.numbers}>
            <div>
              <dt>{t.soldName}</dt>
              <dd>{broker.sold}</dd>
            </div>
            <div>
              <dt>{t.experience}</dt>
              <dd>{yearsText(broker.years ?? 0, t)}</dd>
            </div>
          </dl>
          <dl className={styles.facts}>
            <div>
              <dt>{t.office}</dt>
              <dd>{broker.office}</dd>
            </div>
            {broker.address ? (
              <div>
                <dt>{t.address}</dt>
                <dd>{broker.address}</dd>
              </div>
            ) : null}
          </dl>
          {broker.areas.length ? (
            <section className={styles.areas} aria-label={t.works}>
              <h2>{t.works}</h2>
              <ul>
                {broker.areas.map((a) => (
                  <li key={a.en}>{nameIn(a, locale)}</li>
                ))}
              </ul>
            </section>
          ) : null}
        </article>
        <aside className={`${styles.card} ${styles.give}`}>
          <h2>{t.give}</h2>
          <p>{t.giveSub}</p>
          <Link href={loggedIn ? '/app/with-broker' : '/register'} prefetch={false}>
            {t.giveGo}
          </Link>
        </aside>
      </div>
    </div>
  );
}
