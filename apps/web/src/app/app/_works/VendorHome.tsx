'use client';

import Link from 'next/link';
import { Icon, ICON } from '../../../components/icons';
import { useMessages } from '../../../components/PreferencesProvider';
import agreement from '../_agreement/Agreement.module.css';
import { PAPER } from '../_agreement/AgreementsScreen';
import { useAgreementNumbers } from '../_agreement/useAgreementNumbers';
import home from '../_customer/Customer.module.css';
import enquiry from '../_enquiry/Enquiry.module.css';

/** Home of a vendor until his own panel is built (Part 8): the work that builders ask him for (V4-2; Phase 6.8). */
export function VendorHome() {
  const { agreement: t } = useMessages();
  const waiting = useAgreementNumbers();
  const [title, sub] = t.work.home;
  return (
    <div className={home.page}>
      <section className={home.card} aria-label={title}>
        <div className={home.hero}>
          <div className={home.heroText}>
            <h2 className={home.heroTitle}>{title}</h2>
            <p className={home.heroSub}>{sub}</p>
          </div>
        </div>
        <ul className={home.jobs}>
          <li>
            <Link href="/app/agreements" className={home.job}>
              <span className={home.jobIcon}>
                <Icon path={PAPER} size={21} strokeWidth={1.9} />
              </span>
              <span className={home.jobText}>
                <b>{t.pages.agreements[0]}</b>
                <span>{t.work.list.VENDOR}</span>
              </span>
              {waiting > 0 ? <span className={agreement.count}>{waiting}</span> : null}
              <Icon path={ICON.chevronRight} size={18} className={home.go} />
            </Link>
          </li>
        </ul>
      </section>
      <p className={enquiry.quiet}>{t.work.homeSoon}</p>
    </div>
  );
}
