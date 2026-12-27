'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { dateText } from '../../../lib/date';
import { ControlLines } from '../_admin/ControlLines';
import { AddText, CityCell, type Column, ControlCard, ControlTable, NameCell, useControlTable } from '../_admin/ControlTable';
import control from '../_admin/ControlTable.module.css';
import { MemberSearch } from '../_admin/ListTools';
import members from '../_admin/Members.module.css';
import { FIRST, type Place, useList } from '../_admin/useList';
import enquiry from '../_enquiry/Enquiry.module.css';
import find from '../_find/Find.module.css';
import { useMember } from '../member-context';
import styles from './Land.module.css';
import { LAND_ICON, type LandLine, landSize } from './land-types';
import { OnlyYou, PaperMarks } from './LandParts';

interface View {
  text: string;
  q: string;
  place: Place;
}
const ALL: View = { text: '', q: '', place: FIRST };
let kept: { id: string; view: View } | null = null;

/** "Land bank" (P3 Company; Phase 7.2): every land with how far its papers are. */
export function LandsScreen() {
  const { messages } = usePreferences();
  const t = messages.lands;
  const { id } = useMember();
  const wide = useControlTable();
  const [view, setView] = useState<View>(() => (kept?.id === id ? kept.view : ALL));
  useEffect(() => {
    kept = { id, view };
  }, [id, view]);
  const list = useList<LandLine>(`/developer/lands${view.q ? `?q=${encodeURIComponent(view.q)}` : ''}`, view.place, (place) => setView((v) => ({ ...v, place })));
  const none = list.items?.length === 0 && !view.q;
  const add = (
    <Link href="/app/land/add" className={control.add}>
      <AddText text={t.add} />
    </Link>
  );
  const search = <MemberSearch text={view.text} q={view.q} label={t.search} placeholder={t.search} paper onText={(text) => setView((v) => ({ ...v, text }))} onSearch={(q) => setView((v) => ({ ...v, q, place: FIRST }))} />;
  const empty = view.q
    ? {
        icon: LAND_ICON,
        title: t.nothing,
        action: (
          <button type="button" className={find.goFind} onClick={() => setView(ALL)}>
            {t.showAll}
          </button>
        ),
      }
    : {
        icon: LAND_ICON,
        title: t.none,
        sub: t.noneSub,
        action: (
          <Link href="/app/land/add" className={find.goFind}>
            {t.add}
          </Link>
        ),
      };
  const columns: Column<LandLine>[] = [
    { label: t.land, cell: (l) => <NameCell square mark={<Icon path={LAND_ICON} size={18} />} name={<Link href={`/app/land/${l.id}`} className={styles.name}>{l.name}</Link>} sub={<CityCell city={l.place} />} /> },
    { label: t.survey, width: 190, cell: (l) => l.surveys ?? '—' },
    { label: t.size, width: 130, cell: (l) => landSize(l, messages) ?? '—' },
    { label: t.papersHead, width: 330, cell: (l) => <PaperMarks land={l} /> },
    { label: t.since, width: 120, cell: (l) => dateText(l.at) },
    {
      label: messages.admin.action,
      width: 80,
      cell: (l) => (
        <Link href={`/app/land/${l.id}`} className={enquiry.arrow} aria-label={`${messages.admin.view}: ${l.name}`}>
          <Icon path={ICON.chevronRight} size={16} strokeWidth={2.2} />
        </Link>
      ),
    },
  ];
  return (
    <div className={styles.page}>
      {wide ? (
        <ControlCard head={none ? <h2 className={styles.heading}>{t.title}</h2> : search} right={none ? undefined : add}>
          <ControlTable list={list} columns={columns} empty={empty} />
        </ControlCard>
      ) : (
        <>
          {none ? null : search}
          <ControlLines
            list={list}
            add={none ? undefined : add}
            empty={empty}
            line={(l) => ({
              mark: <Icon path={LAND_ICON} size={20} strokeWidth={1.7} />,
              name: l.name,
              href: `/app/land/${l.id}`,
              sub: (
                <p className={members.whoMail}>
                  <CityCell city={[l.place, landSize(l, messages)].filter(Boolean).join(' · ')} />
                </p>
              ),
              third: <PaperMarks land={l} />,
            })}
          />
        </>
      )}
      <OnlyYou />
    </div>
  );
}
