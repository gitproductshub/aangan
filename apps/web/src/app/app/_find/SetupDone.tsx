'use client';

import Link from 'next/link';
import { Icon } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { BrokerFace } from '../../../components/broker/BrokerFace';
import { SITE_ICON } from '../../(site)/_site/site-icons';
import { AutoReply, ContactLinks } from '../_enquiry/ContactLinks';
import type { EnquiryFull } from '../_enquiry/enquiry-types';
import { nameIn } from '../_property/property-types';
import styles from './SetupDone.module.css';

/** All shops of the package are asked: their numbers, one card for each. */
export function SetupDone({ asked, onAgain }: { asked: EnquiryFull[]; onAgain: () => void }) {
  const { messages, locale } = usePreferences();
  const t = messages.homeSetup;
  return (
    <div className={styles.page}>
      <section className={styles.top} aria-labelledby="setup-done">
        <span className={styles.mark}>
          <Icon path={SITE_ICON.tick} size={24} strokeWidth={2.8} />
        </span>
        <div>
          <h2 id="setup-done">{t.done}</h2>
          <p>{t.doneSub}</p>
        </div>
      </section>
      <ul className={styles.shops}>
        {asked.map((e) => (
          <li key={e.id}>
            <Link href={`/app/enquiries/${e.id}`} className={styles.shop}>
              <BrokerFace name={e.name ?? '?'} photo={e.shop?.photo ?? null} />
              <span>
                <b>{e.name ?? messages.enquiry.away}</b>
                <span>{e.shop?.categories.map((c) => nameIn(c, locale)).join(' · ')}</span>
              </span>
            </Link>
            <ContactLinks enquiry={e} />
            <AutoReply enquiry={e} />
          </li>
        ))}
      </ul>
      <p className={styles.note}>{messages.enquiry.ofShop.outside}</p>
      <div className={styles.next}>
        <Link href="/app/enquiries?side=out">{t.mineAll}</Link>
        <button type="button" onClick={onAgain}>
          {t.again}
        </button>
      </div>
    </div>
  );
}
