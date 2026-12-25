'use client';

import Link from 'next/link';
import { useState } from 'react';
import { OptionGroup } from '../../../components/OptionGroup';
import { useMessages } from '../../../components/PreferencesProvider';
import { Nothing } from '../_admin/ControlTable';
import { CLOCK } from '../_admin/MembersTop';
import { FIRST, type Place } from '../_admin/useList';
import styles from './Find.module.css';
import { HEART } from './Heart';
import { Results } from './Results';

type Tab = 'saved' | 'seen';
/** Coming back from a property shows the same tab and page (this tab of the browser). */
let kept: { tab: Tab; place: Place } = { tab: 'saved', place: FIRST };

/** The properties a customer saved, and the ones he looked at (P5 Kharidna: favorites, recently viewed). */
export function SavedScreen() {
  const t = useMessages().find;
  const [view, setView] = useState(kept);
  const show = (next: typeof kept) => {
    kept = next;
    setView(next);
  };
  const { tab, place } = view;
  return (
    <div className={styles.page}>
      <div className={styles.savedTabs}>
        <OptionGroup
          label={t.which}
          look="tabs"
          options={[
            { value: 'saved', label: t.savedTab },
            { value: 'seen', label: t.seenTab },
          ]}
          value={tab}
          onChange={(next: Tab) => show({ tab: next, place: FIRST })}
        />
      </div>
      <Results
        key={tab}
        path={`/properties/${tab}`}
        place={place}
        onPlace={(next) => show({ tab, place: next })}
        empty={
          <div className={`${styles.card} ${styles.none}`}>
            <Nothing icon={tab === 'saved' ? HEART : CLOCK} title={tab === 'saved' ? t.noSaved : t.noSeen} sub={tab === 'saved' ? t.noSavedSub : t.noSeenSub} />
            <Link href="/app/find" className={styles.goFind}>
              {t.title}
            </Link>
          </div>
        }
      />
    </div>
  );
}
