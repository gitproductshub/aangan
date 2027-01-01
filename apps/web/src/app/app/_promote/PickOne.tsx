'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ListFooter } from '../../../components/ListFooter';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { placeText } from '../../../components/project/project-look';
import { SkeletonList } from '../../../components/Skeleton';
import admin from '../_admin/Admin.module.css';
import { AddText, Nothing } from '../_admin/ControlTable';
import control from '../_admin/ControlTable.module.css';
import { DialogFrame } from '../_admin/DialogFrame';
import { areaOf, nameOf } from '../_admin/listing-types';
import { SpotMark } from '../_admin/SpotMark';
import { FIRST, type Place, useList } from '../_admin/useList';
import type { ListingLine } from '../_property/property-types';
import type { ProjectLine } from '../_projects/project-types';
import dialog from '../Settings.module.css';
import { PLACE_ICON } from './promote-types';

/** Which of his properties or projects on the website; a tap goes on to its payment. */
export function PickOne({ what, onPick, onClose }: { what: 'PROPERTY' | 'PROJECT'; onPick: (id: string) => Promise<string | null>; onClose: () => void }) {
  const { messages, locale } = usePreferences();
  const t = messages.promote.pick;
  const [place, setPlace] = useState<Place>(FIRST);
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);
  const house = what === 'PROPERTY';
  const list = useList<ListingLine | ProjectLine>(house ? '/my-listings?status=LIVE' : '/builder/projects?status=LIVE', place, setPlace);
  const lineOf = (row: ListingLine | ProjectLine) => {
    const spot = house ? { listing: row as ListingLine, project: null } : { listing: null, project: row as ProjectLine };
    return { spot, name: spot.listing ? nameOf(spot.listing, messages, locale) : (spot.project?.name ?? messages.project.noName), sub: spot.listing ? areaOf(spot.listing, messages, locale) : spot.project ? placeText(spot.project, locale) : '' };
  };
  const pick = async (id: string) => {
    setBusy(true);
    const said = await onPick(id);
    setWrong(said);
    setBusy(false);
  };
  return (
    <DialogFrame title={t.title[what]} icon={PLACE_ICON[what]} busy={busy} error={wrong} onClose={onClose}>
      {!list.items ? (
        list.failed ? (
          <LoadFailed onRetry={() => void list.load()} />
        ) : (
          <SkeletonList rows={3} label={messages.common.loading} />
        )
      ) : list.items.length === 0 ? (
        <Nothing
          icon={PLACE_ICON[what]}
          title={t.none[what][0] ?? ''}
          sub={t.none[what][1]}
          action={
            <Link href={house ? '/app/listings/add' : '/app/projects/add'} className={control.add}>
              <AddText text={t.add[what]} />
            </Link>
          }
        />
      ) : (
        <>
          <ul className={`${admin.history} ${admin.results}`}>
            {list.items.map((row) => {
              const { spot, name, sub } = lineOf(row);
              return (
                <li key={row.id}>
                  <button type="button" className={`${dialog.device} ${admin.result}`} disabled={busy} onClick={() => void pick(row.id)}>
                    <SpotMark spot={spot} />
                    <span className={dialog.deviceText}>
                      <span className={`${dialog.deviceName} ${admin.resultLine}`}>{name}</span>
                      <span className={`${dialog.deviceSub} ${admin.resultLine}`}>{sub}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {list.pager && list.pager.pages > 1 ? <ListFooter {...list.pager} /> : null}
        </>
      )}
    </DialogFrame>
  );
}
