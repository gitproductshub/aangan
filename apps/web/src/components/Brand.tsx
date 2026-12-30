'use client';

import { HOUSE_ICON } from '../lib/brand';
import styles from './Brand.module.css';
import { BrandLogo } from './BrandLogo';
import { Icon } from './icons';
import { usePreferences } from './PreferencesProvider';

export function Brand() {
  const { brand } = usePreferences();
  return (
    <span className={styles.brand}>
      <BrandLogo high={42}>
        <span className={styles.mark}>
          <Icon path={HOUSE_ICON} size={22} />
        </span>
        <span className={styles.word}>{brand.name}</span>
      </BrandLogo>
    </span>
  );
}
