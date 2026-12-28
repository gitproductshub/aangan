'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useMessages } from '../../../components/PreferencesProvider';
import { api } from '../../../lib/api';
import styles from './Services.module.css';
import type { OwnShop } from './vendor-types';

/** Where people see this: on the page of the shop, or what is missing until then. */
export function ShopStrip({ text }: { text: string }) {
  const { myShop: shopWords, myServices: t } = useMessages();
  const [shop, setShop] = useState<OwnShop | null>(null);
  useEffect(() => void api<OwnShop>('/vendor/shop').then((res) => res.ok && setShop(res.data)), []);
  return (
    <p className={styles.strip}>
      {shop && !shop.publicId ? t.notYet : text}{' '}
      {shop ? (
        <Link href={shop.publicId ? `/vendors/${shop.publicId}` : '/app/shop'} prefetch={false}>
          {shop.publicId ? shopWords.openSee : shopWords.homeStart}
        </Link>
      ) : null}
    </p>
  );
}
