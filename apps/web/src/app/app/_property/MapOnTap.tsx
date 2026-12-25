'use client';

import { type ReactNode, useState } from 'react';
import { Icon } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { PIN } from '../_admin/MemberRows';
import styles from './Media.module.css';

/** Lite mode: a map is many pictures, so it comes only when it is wanted. */
export function MapOnTap({ children }: { children: ReactNode }) {
  const { lite, messages } = usePreferences();
  const [open, setOpen] = useState(false);
  if (!lite || open) return children;
  return (
    <button type="button" className={styles.setPin} onClick={() => setOpen(true)}>
      <Icon path={PIN} size={19} strokeWidth={1.9} />
      {messages.find.showMap}
    </button>
  );
}
