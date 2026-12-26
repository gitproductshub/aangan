'use client';

import type { UnitFields, UnitState } from '@aangan/validation';
import { useState } from 'react';
import { Badge } from '../../../components/Chip';
import { ListFooter } from '../../../components/ListFooter';
import { LoadFailed } from '../../../components/LoadFailed';
import { OptionGroup } from '../../../components/OptionGroup';
import { usePreferences } from '../../../components/PreferencesProvider';
import { KIND_ICON, typeText } from '../../../components/project/project-look';
import { SkeletonList } from '../../../components/Skeleton';
import { fill } from '../../../i18n/config';
import { numberText, priceText } from '../../../lib/money';
import { Nothing } from '../_admin/ControlTable';
import { FIRST, type Place, useList } from '../_admin/useList';
import { UNIT_TONE } from '../_projects/unit-types';
import property from '../_property/Property.module.css';
import styles from './Agreement.module.css';

type LentUnit = UnitFields & { id: string; status: UnitState };

/** The units a broker may sell, as they stand now: free, booked or sold, never whom one is booked for (V4-2; Phase 6.6). */
export function SharedUnits({ id }: { id: string }) {
  const { messages } = usePreferences();
  const { agreement: t, project, projects, property: words, site } = messages;
  const [view, setView] = useState<{ free: boolean; place: Place }>({ free: true, place: FIRST });
  const list = useList<LentUnit>(`/agreements/${id}/units${view.free ? '?status=AVAILABLE' : ''}`, view.place, (place) => setView((v) => ({ ...v, place })));
  return (
    <section className={property.card} aria-label={projects.units.title}>
      <div className={styles.head}>
        <h3 className={property.partTitle}>{t.share.yours}</h3>
        <OptionGroup
          look="tabs"
          label={t.share.yours}
          options={[
            { value: 'free', label: t.share.free },
            { value: 'all', label: messages.admin.all },
          ]}
          value={view.free ? 'free' : 'all'}
          onChange={(value) => setView({ free: value === 'free', place: FIRST })}
        />
      </div>
      {!list.items ? (
        list.failed ? (
          <LoadFailed onRetry={() => void list.load()} />
        ) : (
          <SkeletonList rows={3} label={messages.common.loading} />
        )
      ) : list.items.length === 0 ? (
        <Nothing icon={KIND_ICON.FLAT} title={projects.units.noneHere} />
      ) : (
        <>
          <ul className={styles.list}>
            {list.items.map((u) => (
              <li key={u.id} className={styles.unitRow}>
                <span>
                  <b>{u.name}</b>
                  <span className={styles.small}>{[typeText(u, project, words), u.area && fill(project.sqft, { n: numberText(u.area) })].filter(Boolean).join('  ·  ')}</span>
                </span>
                <span>
                  <b>{u.price ? priceText(u.price, site.money) : projects.units.priceOpen}</b>
                  <Badge tone={UNIT_TONE[u.status]}>{projects.units.state[u.status]}</Badge>
                </span>
              </li>
            ))}
          </ul>
          <div className={styles.unitFoot}>
            <ListFooter {...list.pager} />
          </div>
        </>
      )}
    </section>
  );
}
