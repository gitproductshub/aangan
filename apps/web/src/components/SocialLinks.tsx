'use client';

import { SOCIAL_ICON, SOCIAL_NAME } from '../lib/brand';
import { Icon } from './icons';
import { usePreferences } from './PreferencesProvider';
import styles from './SocialLinks.module.css';

/** The pages of Aangan on other platforms (branding, Phase 10.12); nothing while there is none. */
export function SocialLinks() {
  const { brand } = usePreferences();
  if (!brand.social.length) return null;
  return (
    <ul className={styles.links}>
      {brand.social.map(([kind, link]) => (
        <li key={kind}>
          <a href={link} target="_blank" rel="noopener noreferrer" aria-label={SOCIAL_NAME[kind]}>
            <Icon path={SOCIAL_ICON[kind]} size={20} strokeWidth={1.8} />
          </a>
        </li>
      ))}
    </ul>
  );
}
