'use client';

import { LOCKER_PAPERS } from '@aangan/validation';
import { useCallback, useState } from 'react';
import { Badge } from '../../../components/Chip';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { initials } from '../../../lib/panel-nav';
import { ControlLines } from '../_admin/ControlLines';
import lines from '../_admin/ControlLines.module.css';
import { CityCell, type Column, ControlCard, ControlTable, NameCell, RowButton, useControlTable } from '../_admin/ControlTable';
import control from '../_admin/ControlTable.module.css';
import { Fact, InfoCard } from '../_admin/InfoCard';
import look from '../_admin/Listings.module.css';
import { MemberSearch } from '../_admin/ListTools';
import members from '../_admin/Members.module.css';
import { ReasonDialog } from '../_admin/ReasonDialog';
import { FIRST, type Place, useList } from '../_admin/useList';
import { PhotoCard } from '../_property/PhotoCard';
import type { PaperFile } from './locker-types';
import styles from './Locker.module.css';
import { PAPER, PaperFiles } from './PaperFiles';

/** Answers of GET /admin/papers and /admin/papers/:id (apps/api/src/developer/locker.service.ts). */
interface Shelf {
  id: string;
  name: string | null;
  company: string | null;
  city: string | null;
  papers: PaperFile['paper'][];
}

/** The document locker for staff whose role has it (P7 "sirf permission ke saath"; Phase 9.8): find the project, say why, see the paper. */
export function PaperRoom() {
  const { messages } = usePreferences();
  const { paperRoom: t, locker, admin: a, project } = messages;
  const wide = useControlTable();
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [place, setPlace] = useState<Place>(FIRST);
  const [open, setOpen] = useState<Shelf | null>(null);
  const [files, setFiles] = useState<PaperFile[] | null>(null);
  const [asked, setAsked] = useState<PaperFile | null>(null);
  const [photo, setPhoto] = useState<{ id: string; url: string } | null>(null);
  const list = useList<Shelf>(`/admin/papers?q=${encodeURIComponent(q)}`, place, setPlace);
  const closePhoto = useCallback(() => setPhoto(null), []);
  const nameOf = (s: Shelf) => s.name ?? project.noName;
  const show = async (s: Shelf) => {
    setFiles(null);
    setOpen(s);
    const res = await api<{ files: PaperFile[] }>(`/admin/papers/${s.id}`);
    setFiles(res.ok ? res.data.files : []);
  };
  const see = async (file: PaperFile, reason: string) => {
    // The tab has to be opened by the tap itself: later the browser would block it.
    const tab = file.kind === 'PDF' ? window.open('', '_blank') : null;
    const res = await api<{ url: string }>(`/admin/papers/files/${file.id}/look`, { method: 'POST', body: { reason } });
    if (!res.ok) tab?.close();
    else if (tab) tab.location.replace(res.data.url);
    return res;
  };
  const papers = (s: Shelf) => (
    <span className={look.chips}>
      {s.papers.map((p) => (
        <Badge key={p} tone="info">
          {project.papers.names[p]}
        </Badge>
      ))}
    </span>
  );
  const search = (
    <MemberSearch
      className={wide ? look.search : undefined}
      text={text}
      q={q}
      label={t.searchPh}
      placeholder={t.searchPh}
      book
      onText={setText}
      onSearch={(next) => {
        setQ(next);
        setPlace(FIRST);
      }}
    />
  );
  const empty = { icon: PAPER, title: t.none, sub: t.noneSub };
  const columns: Column<Shelf>[] = [
    { label: locker.project, cell: (s) => <NameCell mark={initials(nameOf(s))} square name={nameOf(s)} sub={s.company} /> },
    { label: a.city, width: 170, cell: (s) => <CityCell city={s.city} /> },
    { label: messages.panelMenu.papers, width: 330, cell: papers },
  ];
  const card = photo ? (
    <PhotoCard photos={[{ ...photo, width: null, height: null }]} at={0} onAt={() => undefined} onClose={closePhoto} zoom={{ more: messages.site.one.zoomIn, less: messages.site.one.zoomOut }} />
  ) : asked && open ? (
    <ReasonDialog
      title={t.why}
      sub={fill(t.whySub, { p: project.papers.names[asked.paper], n: nameOf(open) })}
      button={t.see}
      send={(reason) => see(asked, reason)}
      onClose={() => setAsked(null)}
      onDone={({ url }) => {
        if (asked.kind === 'PHOTO') setPhoto({ id: asked.id, url });
        setAsked(null);
      }}
    />
  ) : open ? (
    <InfoCard
      mark={initials(nameOf(open))}
      name={nameOf(open)}
      under={<span className={control.small}>{open.company}</span>}
      facts={
        <Fact label={a.city}>{open.city ?? '—'}</Fact>
      }
      onClose={() => setOpen(null)}
    >
      <p className={styles.quiet}>{t.tap}</p>
      {files === null ? (
        <SkeletonList rows={2} label={messages.common.loading} />
      ) : (
        LOCKER_PAPERS.map((paper) => {
          const mine = files.filter((f) => f.paper === paper);
          return mine.length === 0 ? null : (
            <section key={paper} className={styles.shelf} aria-label={project.papers.names[paper]}>
              <h3>{project.papers.names[paper]}</h3>
              <PaperFiles files={mine} onOpen={async (file) => setAsked(file)} />
            </section>
          );
        })
      )}
    </InfoCard>
  ) : null;
  if (wide)
    return (
      <div className={`${members.page} ${control.page}`}>
        <ControlCard head={<p className={control.by}>{t.noneSub}</p>} right={search}>
          <ControlTable list={list} columns={columns} empty={empty} action={{ label: a.action, width: 110, cell: (s) => <RowButton text={a.view} name={nameOf(s)} onClick={() => void show(s)} /> }} />
        </ControlCard>
        {card}
      </div>
    );
  return (
    <div className={lines.page}>
      {search}
      <ControlLines list={list} empty={empty} onOpen={(s) => void show(s)} line={(s) => ({ mark: initials(nameOf(s)), name: nameOf(s), sub: s.company, third: papers(s) })} />
      {card}
    </div>
  );
}
