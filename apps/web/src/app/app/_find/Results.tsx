'use client';

import { type ReactNode, useEffect } from 'react';
import { ListFooter } from '../../../components/ListFooter';
import { LoadFailed } from '../../../components/LoadFailed';
import { useMessages } from '../../../components/PreferencesProvider';
import { Tiles } from '../../../components/property/PropertyTile';
import { SkeletonList } from '../../../components/Skeleton';
import { type Place, useList } from '../_admin/useList';
import type { OpenLine } from './find-types';
import styles from './Find.module.css';
import { FoundCard } from './FoundCard';

/** One page of properties as cards; `head` stands on top once it is known how many there are. */
export function Results({ path, place, onPlace, head, empty, onShown }: { path: string; place: Place; onPlace: (place: Place) => void; head?: (total: number) => ReactNode; empty: ReactNode; /** Hears what stands on the screen. */ onShown?: (items: OpenLine[]) => void }) {
  const loading = useMessages().common.loading;
  const { items, total, failed, load, pager } = useList<OpenLine>(path, place, onPlace);
  useEffect(() => {
    if (items) onShown?.(items);
  }, [items, onShown]);
  if (!items) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={3} label={loading} />;
  return (
    <>
      {head?.(total)}
      {items.length === 0 ? (
        empty
      ) : (
        <>
          <Tiles panel>
            {items.map((l) => (
              <FoundCard key={l.id} listing={l} />
            ))}
          </Tiles>
          <div className={styles.foot}>
            <ListFooter {...pager} />
          </div>
        </>
      )}
    </>
  );
}
