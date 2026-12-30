'use client';

import type { ReactNode } from 'react';
import { type Listed, listerOf } from '../../app/app/_property/property-types';
import { Icon } from '../icons';
import { usePreferences } from '../PreferencesProvider';
import styles from './Look.module.css';

export const CALL = 'M5 4h4l2 5l-2.5 1.5a11 11 0 0 0 5 5l1.5-2.5l5 2v4a2 2 0 0 1-2 2a16 16 0 0 1-15-15a2 2 0 0 1 2-2';
export const WHATSAPP = 'M3 21l1.65-3.8a9 9 0 1 1 3.4 2.9l-5.05.9';
const PERSON = 'M8 7a4 4 0 1 0 8 0a4 4 0 0 0-8 0M6 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2';

/** Top of the contact card: only the role of the one who put it up; `known` is told in a panel once he may be known. */
export function Lister({ by, known, children }: { by: Listed['by']; known?: { face: string; role: string; name: string }; children?: ReactNode }) {
  const {
    brand,
    messages: { site, panel },
  } = usePreferences();
  const role = listerOf(by);
  return (
    <div className={styles.person}>
      <span aria-hidden="true">{known ? <b>{known.face}</b> : <Icon path={PERSON} size={24} />}</span>
      <div>
        <p>{known ? known.role : site.one.by}</p>
        <p>{known ? known.name : role === 'AANGAN' ? brand.name : role ? panel.role[role] : null}</p>
        {children}
      </div>
    </div>
  );
}
