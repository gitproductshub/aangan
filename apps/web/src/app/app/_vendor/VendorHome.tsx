'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Icon, ICON } from '../../../components/icons';
import { useMessages } from '../../../components/PreferencesProvider';
import { api } from '../../../lib/api';
import { BILL, PAPER, PICTURES, STAR, TAG } from '../../../lib/page-icons';
import { SECTION_ICON } from '../../../lib/panel-nav';
import { ROLE_ICONS } from '../../../lib/role-icons';
import control from '../_admin/ControlTable.module.css';
import agreement from '../_agreement/Agreement.module.css';
import { useAgreementNumbers } from '../_agreement/useAgreementNumbers';
import board from '../_board/Board.module.css';
import home from '../_customer/Customer.module.css';
import { useEnquiryNumbers } from '../_enquiry/useEnquiryNumbers';
import { usePageOff } from '../member-context';
import type { OwnShop } from './vendor-types';
import { VendorBoard } from './VendorBoard';

/** Home of a vendor (Part 8): the shop first, until everybody can see it; then the dashboard (Phase 8.8). Below it every page of the panel. */
export function VendorHome() {
  const { agreement: papers, brokerPlan, enquiry, myRatings, myShop: t, myServices, panel } = useMessages();
  const waiting = useAgreementNumbers();
  const asked = useEnquiryNumbers(true);
  const [shop, setShop] = useState<OwnShop | null>(null);
  const rows = [
    ['/app/enquiries', SECTION_ICON.enquiries, panel.title.enquiries, enquiry.ofShop.homeHint, asked?.in ?? 0],
    ['/app/shop', ROLE_ICONS.vendor, t.title, t.homeHint, 0],
    ['/app/services', TAG, myServices.title, myServices.homeHint, 0],
    ['/app/old-work', PICTURES, myServices.work, myServices.workSub, 0],
    ['/app/ratings', STAR, myRatings.title, myRatings.homeHint, 0],
    ['/app/agreements', PAPER, papers.pages.agreements[0] ?? '', papers.work.list.VENDOR, waiting],
    ['/app/plan', BILL, brokerPlan.title, brokerPlan.homeHint, 0],
  ] as const;
  // His public page is switched off (Phase 10.5): nothing is known of the shop, the dashboard stays.
  const off = usePageOff('/app/shop');
  useEffect(() => {
    if (!off) void api<OwnShop>('/vendor/shop').then((res) => res.ok && setShop(res.data));
  }, [off]);
  const open = shop?.publicId;
  const title = open ? (shop.name ?? '') : t.homeTitle;
  return (
    <div className={home.page}>
      {open || off ? <VendorBoard asked={asked?.in} works={waiting} /> : null}
      <section className={home.card} aria-label={title}>
        {off ? null : (
          <div className={home.hero} style={shop ? undefined : { visibility: 'hidden' }}>
            <div className={home.heroText}>
              <h2 className={home.heroTitle}>{title}</h2>
              <p className={home.heroSub}>{open ? t.open : t.homeSub}</p>
            </div>
            <Link href={open ? `/vendors/${open}` : '/app/shop'} className={control.add} prefetch={false}>
              {open ? t.openSee : t.homeStart}
            </Link>
          </div>
        )}
        <ul className={`${home.jobs} ${board.work}`}>
          {rows.map(([href, icon, name, hint, n]) => (
            <li key={href}>
              <Link href={href} className={home.job}>
                <span className={home.jobIcon}>
                  <Icon path={icon} size={21} strokeWidth={1.9} />
                </span>
                <span className={home.jobText}>
                  <b>{name}</b>
                  <span>{hint}</span>
                </span>
                {n > 0 ? <span className={agreement.count}>{n}</span> : null}
                <Icon path={ICON.chevronRight} size={18} className={home.go} />
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
