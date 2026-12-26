'use client';

import { LISTING_PURPOSES, type ListingPurpose } from '@aangan/validation';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Badge, Chip, ChipGroup } from '../../../components/Chip';
import { ListFooter } from '../../../components/ListFooter';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { PropertyTile, Tiles } from '../../../components/property/PropertyTile';
import { SkeletonList } from '../../../components/Skeleton';
import { dateText } from '../../../lib/date';
import { AddText, Nothing } from '../_admin/ControlTable';
import control from '../_admin/ControlTable.module.css';
import { MemberSearch } from '../_admin/ListTools';
import { FIRST, type Place, useList } from '../_admin/useList';
import find from '../_find/Find.module.css';
import { FORM_ICON } from '../_property/property-types';
import { useMember } from '../member-context';
import styles from './Diary.module.css';
import { DiaryFrame, DiaryTabs } from './DiaryFrame';
import { type PrivateLine, tileOf } from './diary-types';

interface View {
  purpose: ListingPurpose | null;
  text: string;
  q: string;
  place: Place;
}
const ALL: View = { purpose: null, text: '', q: '', place: FIRST };
let kept: { id: string; view: View } | null = null;

/** "Private property" (P4; Phase 5.5): the same card that every property has, with "Only you" on it. */
export function PropertyListScreen() {
  const { messages } = usePreferences();
  const t = messages.diary;
  const { id } = useMember();
  const [view, setView] = useState<View>(() => (kept?.id === id ? kept.view : ALL));
  useEffect(() => {
    kept = { id, view };
  }, [id, view]);
  const change = (next: Partial<View>) => setView((v) => ({ ...v, place: FIRST, ...next }));
  const { purpose, q } = view;
  const list = useList<PrivateLine>(`/broker/diary/property?${new URLSearchParams({ ...(purpose && { purpose }), ...(q && { q }) })}`, view.place, (place) => setView((v) => ({ ...v, place })));
  return (
    <DiaryFrame>
      <div className={styles.top}>
        <DiaryTabs value="property" />
        <div className={styles.topRight}>
          <MemberSearch text={view.text} q={q} label={t.propertySearch} placeholder={t.propertySearch} book onText={(text) => setView((v) => ({ ...v, text }))} onSearch={(next) => change({ q: next })} />
          <Link href="/app/diary/property/add" className={control.add}>
            <AddText text={t.propertyShort} />
          </Link>
        </div>
      </div>
      <ChipGroup label={t.hisProperty}>
        <Chip selected={!purpose} onClick={() => change({ purpose: null })}>
          {t.all}
        </Chip>
        {LISTING_PURPOSES.map((p) => (
          <Chip key={p} selected={purpose === p} onClick={() => change({ purpose: p })}>
            {p === 'RENT' ? messages.site.forRent : messages.site.forSale}
          </Chip>
        ))}
      </ChipGroup>
      {!list.items ? (
        list.failed ? (
          <LoadFailed onRetry={() => void list.load()} />
        ) : (
          <SkeletonList rows={3} label={messages.common.loading} />
        )
      ) : list.items.length === 0 ? (
        <div className={`${find.card} ${find.none}`}>
          {purpose || q ? (
            <Nothing
              icon={FORM_ICON.HOME}
              title={t.nothing}
              action={
                <button type="button" className={find.goFind} onClick={() => change(ALL)}>
                  {t.showAll}
                </button>
              }
            />
          ) : (
            <Nothing
              icon={FORM_ICON.HOME}
              title={t.noProperty}
              sub={t.noPropertySub}
              action={
                <Link href="/app/diary/property/add" className={find.goFind}>
                  {t.propertyAdd}
                </Link>
              }
            />
          )}
        </div>
      ) : (
        <>
          <Tiles panel>
            {list.items.map((p, i) => (
              <li key={p.id}>
                <PropertyTile line={tileOf(p)} href={`/app/diary/property/${p.id}`} eager={i < 2} state={<Badge tone="off">{t.private}</Badge>} note={`${t.since} ${dateText(p.at)}`} />
              </li>
            ))}
          </Tiles>
          <ListFooter {...list.pager} />
        </>
      )}
    </DiaryFrame>
  );
}
