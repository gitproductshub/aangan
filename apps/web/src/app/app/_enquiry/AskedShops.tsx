'use client';

import Link from 'next/link';
import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { ROLE_ICONS } from '../../../lib/role-icons';
import land from '../_developer/Land.module.css';
import styles from './Enquiry.module.css';
import type { EnquiryNumbers } from './useEnquiryNumbers';

/** The way of a broker or a builder to the shops he asked (Phase 8.9); only once he asked one. */
export function AskedShops({ numbers }: { numbers: EnquiryNumbers | null }) {
  const t = usePreferences().messages.enquiry.ofShop;
  if (!numbers?.shops) return null;
  return (
    <Link href="/app/enquiries/asked" className={land.safe}>
      <span aria-hidden="true">
        <Icon path={ROLE_ICONS.vendor} size={20} strokeWidth={1.9} />
      </span>
      <p>
        <b>{`${t.asked} (${numbers.shops})`}</b>
        {t.askedSub}
      </p>
      <Icon path={ICON.chevronRight} size={18} className={styles.go} />
    </Link>
  );
}
