'use client';

import { useState } from 'react';
import { ListFooter } from '../../../components/ListFooter';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { PropertyTile, Tiles } from '../../../components/property/PropertyTile';
import { SkeletonList } from '../../../components/Skeleton';
import { fill } from '../../../i18n/config';
import { dateText } from '../../../lib/date';
import { Nothing } from '../_admin/ControlTable';
import { FIRST, type Place, useList } from '../_admin/useList';
import find from '../_find/Find.module.css';
import { FORM_ICON } from '../_property/property-types';
import styles from './Agreement.module.css';
import { feeText, type LentLine } from './agreement-types';

/** Coming back from one shows the same page of the list (this tab of the browser). */
let kept: Place = FIRST;

/** "Given to me" of a broker (P4 Network; Phase 5.6): what owners and other brokers gave him by agreement. A tap opens the agreement with the property. */
export function GivenScreen() {
  const { messages } = usePreferences();
  const t = messages.agreement;
  const [place, setPlace] = useState(kept);
  const list = useList<LentLine>('/agreements/properties', place, (next) => {
    kept = next;
    setPlace(next);
  });
  if (!list.items) return list.failed ? <LoadFailed onRetry={() => void list.load()} /> : <SkeletonList rows={3} label={messages.common.loading} />;
  if (list.items.length === 0)
    return (
      <div className={`${find.card} ${find.none}`}>
        <Nothing icon={FORM_ICON.HOME} title={t.b2b.noGiven} sub={t.b2b.noGivenSub} />
      </div>
    );
  return (
    <div className={find.page}>
      <Tiles panel>
        {list.items.map((a, i) => (
          <li key={a.id}>
            <PropertyTile line={a.property} href={`/app/agreements/${a.id}`} eager={i < 2} />
            <p className={styles.under}>
              <b>{a.from}</b>
              <span>{[a.terms && feeText(a.terms, a.kind, t), fill(t.runsTo, { d: dateText(a.validUntil) })].filter(Boolean).join('  ·  ')}</span>
            </p>
          </li>
        ))}
      </Tiles>
      <ListFooter {...list.pager} />
    </div>
  );
}
