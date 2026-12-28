'use client';

import Link from 'next/link';
import { EmptyState } from '../../../components/EmptyState';
import { Icon, ICON } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { CALL, WHATSAPP } from '../../../components/property/Lister';
import look from '../../../components/property/Look.module.css';
import { SkeletonList } from '../../../components/Skeleton';
import { ShopLook } from '../../../components/vendor/ShopLook';
import { rememberTap } from '../../app/_agreement/then';
import property from './Property.module.css';
import site from './Site.module.css';
import { directoryPath } from './site-links';
import type { SiteVendorPage } from './site-types';
import { useAnswer } from './useAnswer';

/** The account cannot work now, or there never was one. */
export function VendorGone() {
  const t = usePreferences().messages.site.vendors;
  return (
    <div className={`${site.wrap} ${site.page}`}>
      <h1 className="visually-hidden">{t.gone}</h1>
      <EmptyState
        title={t.gone}
        sub={t.goneSub}
        action={
          <Link href={directoryPath('vendors')} className={site.soonGo}>
            {t.back}
          </Link>
        }
      />
    </div>
  );
}

/** A shop for everybody: what it does, where and when. Never its number: that one opens in the panel of a customer, after the login if need be (Phase 8.3). */
export function VendorScreen({ id, initial }: { id: string; initial: SiteVendorPage | null }) {
  const { messages } = usePreferences();
  const t = messages.site.vendors;
  const { ofShop } = messages.enquiry;
  const { data: shop, failed, gone, again } = useAnswer(initial, `/site/vendors/${id}`);
  if (gone) return <VendorGone />;
  if (!shop) return <div className={`${site.wrap} ${site.page}`}>{failed ? <LoadFailed onRetry={again} /> : <SkeletonList rows={4} label={messages.common.loading} />}</div>;
  const go = { href: `/app/find/vendors/${id}`, prefetch: false, onClick: () => rememberTap(id, 'number') };
  return (
    <div className={`${site.wrap} ${property.page}`}>
      <Link href={directoryPath('vendors')} className={property.back} prefetch={false}>
        <Icon path={ICON.chevronLeft} size={16} strokeWidth={2.4} />
        {t.back}
      </Link>
      <div className={property.under}>
        <ShopLook
          shop={shop}
          side={
            <section className={look.contact} aria-label={ofShop.ask}>
              <h2>{ofShop.ask}</h2>
              <hr />
              <div className={look.two}>
                <Link {...go} className={look.call}>
                  <Icon path={CALL} size={18} />
                  {messages.site.call}
                </Link>
                <Link {...go} className={look.whatsapp}>
                  <Icon path={WHATSAPP} size={18} />
                  {messages.site.whatsapp}
                </Link>
              </div>
              <p className={look.note}>{ofShop.askSub}</p>
              <Link {...go} className={look.ask}>
                {messages.site.one.enquire}
              </Link>
              <p className={look.note}>{ofShop.outside}</p>
            </section>
          }
        />
      </div>
    </div>
  );
}
