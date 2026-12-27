'use client';

import { useState } from 'react';
import { Icon } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { dateText } from '../../../lib/date';
import { ControlLines } from '../_admin/ControlLines';
import { CityCell } from '../_admin/ControlTable';
import { Fact, InfoCard } from '../_admin/InfoCard';
import members from '../_admin/Members.module.css';
import { FIRST, useList } from '../_admin/useList';
import { PinMap } from '../_property/PinBox';
import settings from '../Settings.module.css';
import styles from './Land.module.css';
import { LAND_ICON, type LandLine, landSize } from './land-types';
import { PaperSteps } from './LandPage';
import { PaperMarks } from './LandParts';

/** The land bank of one developer on his page of Super Admin (nobody else gets it): lines, a tap shows everything. */
export function LandsOf({ ownerId }: { ownerId: string }) {
  const { messages } = usePreferences();
  const t = messages.lands;
  const [place, setPlace] = useState(FIRST);
  const [open, setOpen] = useState<LandLine | null>(null);
  const list = useList<LandLine>(`/admin/lands/${ownerId}`, place, setPlace);
  return (
    <section className={settings.card} aria-label={t.ofMember}>
      <p className={settings.heading}>{t.ofMember}</p>
      <p className={settings.sub}>{t.ofMemberSub}</p>
      <div className={styles.inCard}>
        <ControlLines
          list={list}
          empty={{ icon: LAND_ICON, title: t.ofMemberNone }}
          line={(l) => ({
            mark: <Icon path={LAND_ICON} size={20} strokeWidth={1.7} />,
            name: l.name,
            sub: (
              <p className={members.whoMail}>
                <CityCell city={[l.place, landSize(l, messages)].filter(Boolean).join(' · ')} />
              </p>
            ),
            third: <PaperMarks land={l} />,
          })}
          onOpen={setOpen}
        />
      </div>
      {open ? (
        <InfoCard
          mark={<Icon path={LAND_ICON} size={24} strokeWidth={1.7} />}
          name={open.name}
          under={<CityCell city={open.place} />}
          facts={
            <>
              <Fact label={t.survey}>{open.surveys ?? '—'}</Fact>
              <Fact label={t.size}>{landSize(open, messages) ?? '—'}</Fact>
              <Fact label={t.address}>{open.address ?? '—'}</Fact>
              <Fact label={t.since}>{dateText(open.at)}</Fact>
              {open.note ? <Fact label={t.noteLabel}>{open.note}</Fact> : null}
            </>
          }
          onClose={() => setOpen(null)}
        >
          <PaperSteps land={open} />
          {open.pin ? <PinMap pin={open.pin} /> : null}
        </InfoCard>
      ) : null}
    </section>
  );
}
