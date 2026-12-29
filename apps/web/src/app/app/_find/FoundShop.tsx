'use client';

import Link from 'next/link';
import { useCallback, useState } from 'react';
import { EmptyState } from '../../../components/EmptyState';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import look from '../../../components/property/Look.module.css';
import { SkeletonList } from '../../../components/Skeleton';
import { ShopLook } from '../../../components/vendor/ShopLook';
import { api } from '../../../lib/api';
import { directoryPath } from '../../(site)/_site/site-links';
import type { SiteVendorPage } from '../../(site)/_site/site-types';
import { useRefresh } from '../_admin/useRefresh';
import { takeTap } from '../_agreement/then';
import { ContactBox } from '../_enquiry/ContactCard';
import { wordsOf } from '../_enquiry/enquiry-types';
import styles from './Find.module.css';

/** The shop of a vendor for a customer (Phase 8.3), a broker, a builder and a developer (Phase 8.9): the same page as on the website; here the enquiry, and then its number. */
export function FoundShop({ id }: { id: string }) {
  const { messages } = usePreferences();
  const t = messages.site.vendors;
  const [shown, setShown] = useState<{ shop: SiteVendorPage; asked: string | null } | null>(null);
  const [failed, setFailed] = useState<'gone' | 'load' | null>(null);
  // Tapped on the website: it goes on here.
  const [tapped, setTapped] = useState(false);
  const load = useCallback(async () => {
    const [res, asked] = await Promise.all([api<SiteVendorPage>(`/site/vendors/${id}`), api<{ id: string | null }>(`/enquiries/of-shop/${id}`)]);
    setFailed(res.ok && asked.ok ? null : !res.ok && (res.status === 404 || res.status === 400) ? 'gone' : 'load');
    if (!res.ok || !asked.ok) return;
    const tap = takeTap(id);
    setTapped((before) => tap === 'number' || before);
    setShown({ shop: res.data, asked: asked.data.id });
  }, [id]);
  useRefresh(load);
  if (failed === 'gone')
    return (
      <EmptyState
        title={t.gone}
        sub={t.goneSub}
        action={
          <Link href={directoryPath('vendors')} className={styles.goFind}>
            {t.back}
          </Link>
        }
      />
    );
  if (!shown) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={4} label={messages.common.loading} />;
  const words = wordsOf(messages, 'shop');
  return (
    <div>
      <ShopLook
        panel
        shop={shown.shop}
        side={
          <ContactBox about={{ shopId: id }} asked={shown.asked} words={words} start={tapped} head={() => <h3>{words.ask}</h3>}>
            <p className={look.note}>{words.outside}</p>
          </ContactBox>
        }
      />
    </div>
  );
}
