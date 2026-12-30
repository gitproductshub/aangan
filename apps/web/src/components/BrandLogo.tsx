'use client';

import type { ReactNode } from 'react';
import styles from './BrandLogo.module.css';
import { usePreferences } from './PreferencesProvider';

/** The logo of the branding (Phase 10.12) in the place of the house and the name; without one these stay (`children`). */
export function BrandLogo({ high, children }: { /** As high as the house was. */ high: number; children: ReactNode }) {
  const { brand } = usePreferences();
  if (!brand.logo) return children;
  const picture = (src: string, className: string | undefined) => (
    // Its size is not known before it is there, and it is small: no work for the picture service.
    <img src={src} alt={brand.name} className={className} style={{ height: high }} loading="lazy" />
  );
  // Only the one for this look is fetched. Without one for Dark the other stands on a light plate, so it can always be seen.
  return (
    <>
      {picture(brand.logo, brand.logoDark ? `${styles.logo} ${styles.light}` : `${styles.logo} ${styles.plate}`)}
      {brand.logoDark ? picture(brand.logoDark, `${styles.logo} ${styles.dark}`) : null}
    </>
  );
}
