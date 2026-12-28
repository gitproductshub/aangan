'use client';

import { useState } from 'react';
import { ListFooter } from '../../../components/ListFooter';
import { usePreferences } from '../../../components/PreferencesProvider';
import { TICK } from '../_admin/ControlTable';
import { FIRST, useList } from '../_admin/useList';
import property from '../_property/Property.module.css';
import { Act } from '../_property/PropertyView';
import { DealList, MarkDeal } from './DealParts';
import styles from './Sales.module.css';
import type { Deal } from './sales-types';

/** Units sold by one agreement, and whether the commission is paid and came (V3-8; Phase 6.7): the company and the broker read the same. */
export function DealsCard({ id, mine, developer = false, other, active }: { /** The agreement. */ id: string; /** The company reads it. */ mine: boolean; developer?: boolean; other: string; active: boolean }) {
  const { sales: t } = usePreferences().messages;
  const [place, setPlace] = useState(FIRST);
  const [asking, setAsking] = useState<string | null>(null);
  const list = useList<Deal>(`/agreements/${id}/deals`, place, setPlace);
  if (!list.items || (!active && list.items.length === 0)) return null;
  return (
    <section className={`${property.card} ${property.part}`} aria-label={t.here}>
      <h3 className={property.partTitle}>{t.here}</h3>
      {list.items.length === 0 ? (
        <p className={property.nowText}>{mine ? t.hereNone : t.hereNoneMine}</p>
      ) : (
        <>
          <DealList
            deals={list.items}
            developer={developer}
            act={(d) =>
              d.undoneAt || (mine ? d.paidAt : d.gotAt) ? null : (
                <div className={property.acts}>
                  <Act icon={TICK} text={mine ? t.paid : t.got} first onClick={() => setAsking(d.id)} />
                </div>
              )
            }
          />
          <ListFooter {...list.pager} />
        </>
      )}
      <p className={styles.record}>{t.record}</p>
      {asking ? (
        <MarkDeal
          path={mine ? `/builder/deals/${asking}/paid` : `/agreements/${id}/deals/${asking}/got`}
          paid={mine}
          other={other}
          onDone={() => setAsking(null)}
          onClose={() => setAsking(null)}
        />
      ) : null}
    </section>
  );
}
