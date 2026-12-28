'use client';

import { type ReactNode, useState } from 'react';
import { OptionGroup } from '../../../components/OptionGroup';
import { ProjectTile } from '../../../components/project/ProjectTile';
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
import { feeText, type LentLine, type LentProject, unitCount } from './agreement-types';

type Of = 'property' | 'projects';
/** Coming back from one shows the same list (this tab of the browser). */
let kept: { of: Of; place: Place } = { of: 'property', place: FIRST };

/** "Given to me" of a broker (P4 Network; Phase 5.6): what owners and other brokers gave him by agreement, and the projects of builders and developers (Phase 6.6, 7.10). A tap opens the agreement with the property. */
export function GivenScreen() {
  const t = usePreferences().messages.agreement;
  const [view, setView] = useState(kept);
  const go = (next: typeof kept) => {
    kept = next;
    setView(next);
  };
  const onPlace = (place: Place) => go({ ...view, place });
  return (
    <div className={find.page}>
      <OptionGroup
        look="tabs"
        label={t.pages.given[0] ?? ''}
        options={[
          { value: 'property', label: t.share.tabs.property },
          { value: 'projects', label: t.share.tabs.projects },
        ]}
        value={view.of}
        onChange={(of: Of) => go({ of, place: FIRST })}
      />
      {view.of === 'property' ? <Properties place={view.place} onPlace={onPlace} /> : <Projects place={view.place} onPlace={onPlace} />}
    </div>
  );
}

interface Listed {
  place: Place;
  onPlace: (next: Place) => void;
}
function Properties({ place, onPlace }: Listed) {
  const t = usePreferences().messages.agreement;
  const list = useList<LentLine>('/agreements/properties', place, onPlace);
  return (
    <Given list={list} title={t.b2b.noGiven} sub={t.b2b.noGivenSub}>
      {(a, i) => (
        <>
          <PropertyTile line={a.property} href={`/app/agreements/${a.id}`} eager={i < 2} />
          <Under a={a} fee={a.terms && feeText(a.terms, a.kind, t)} />
        </>
      )}
    </Given>
  );
}
function Projects({ place, onPlace }: Listed) {
  const t = usePreferences().messages.agreement;
  const list = useList<LentProject>('/agreements/projects', place, onPlace);
  return (
    <Given list={list} title={t.share.noGiven} sub={t.share.noGivenSub}>
      {(a) => (
        <>
          <ProjectTile line={a.project} href={`/app/agreements/${a.id}`} note={a.units === null ? t.share.whole : unitCount(a.units, t, a.project.kinds)} />
          <Under a={a} fee={a.terms && feeText(a.terms, 'PROJECT', t)} />
        </>
      )}
    </Given>
  );
}
/** Whose it is, his commission, and until when. */
function Under({ a, fee }: { a: Pick<LentLine, 'from' | 'validUntil'>; fee: string | null }) {
  const t = usePreferences().messages.agreement;
  return (
    <p className={styles.under}>
      <b>{a.from}</b>
      <span>{[fee, fill(t.runsTo, { d: dateText(a.validUntil) })].filter(Boolean).join('  ·  ')}</span>
    </p>
  );
}
function Given<T extends { id: string }>({ list, title, sub, children }: { list: ReturnType<typeof useList<T>>; title: string; sub: string; children: (line: T, i: number) => ReactNode }) {
  const { messages } = usePreferences();
  if (!list.items) return list.failed ? <LoadFailed onRetry={() => void list.load()} /> : <SkeletonList rows={3} label={messages.common.loading} />;
  if (list.items.length === 0)
    return (
      <div className={`${find.card} ${find.none}`}>
        <Nothing icon={FORM_ICON.HOME} title={title} sub={sub} />
      </div>
    );
  return (
    <>
      <Tiles panel>
        {list.items.map((a, i) => (
          <li key={a.id}>{children(a, i)}</li>
        ))}
      </Tiles>
      <ListFooter {...list.pager} />
    </>
  );
}
