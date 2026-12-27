'use client';

import type { Pin } from '@aangan/validation';
import dynamic from 'next/dynamic';
import { type ReactNode, useCallback, useState } from 'react';
import { SITE_ICON } from '../../app/(site)/_site/site-icons';
import { MapOnTap } from '../../app/app/_property/MapOnTap';
import { PhotoCard } from '../../app/app/_property/PhotoCard';
import { useMap } from '../../app/app/_property/useMap';
import { fill } from '../../i18n/config';
import { priceText } from '../../lib/money';
import { SECTION_ICON } from '../../lib/panel-nav';
import { Icon, ICON } from '../icons';
import { usePreferences } from '../PreferencesProvider';
import { Photo } from '../property/Photo';
import { Photos } from '../property/Photos';
import { Part } from '../property/PropertyLook';
import styles from '../property/Look.module.css';
import tile from '../property/Tile.module.css';
import { PlotMap } from './PlotMap';
import { KIND_ICON, kindsText, type LookedProject, placeText, type ProjectFile, readyText } from './project-look';
import { PROGRESS_ICON, ProgressPart } from './ProgressPart';
import { PapersPart } from './PapersPart';
import own from './Project.module.css';
import { ProjectUnits } from './ProjectUnits';

const PAPER = 'M14 3v4a1 1 0 0 0 1 1h4M17 21H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7l5 5v11a2 2 0 0 1-2 2zM9 13h6M9 17h4';
const STAR = 'M12 3l2.6 5.3l5.9.9l-4.3 4.1l1 5.8L12 16.4l-5.2 2.7l1-5.8L3.5 9.2l5.9-.9z';
const PLAN = 'M4 4h16v16H4zM4 12h6M14 4v6M10 12v8M14 14h6';
/** Land with its roads, seen from above. */
const MASTER = 'M3 6l6-3l6 3l6-3v15l-6 3l-6-3l-6 3zM9 3v15M15 6v15M3 12l6-2l6 3l6-2';
const CUBE = 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12l8-4.5M12 12v9M12 12L4 7.5';

// The map comes only when it is looked at.
const MapView = dynamic(() => import('../../app/app/_property/MapView').then((m) => m.MapView), { ssr: false });
/** Exactly where it is: a project wants to be found. */
function PlaceMap({ pin, panel }: { pin: Pin; panel: boolean }) {
  const { look, broken } = useMap(undefined, panel ? '/map/look' : '/site/map-look');
  return <MapView look={look} view={{ ...pin, zoom: 16 }} label={usePreferences().messages.project.map} still onBroken={broken} />;
}

/** Floor plans, a master plan or 3D pictures: whole, never cut, and big with a tap. */
function Drawings({ list, label }: { list: ProjectFile[]; label: string }) {
  const { messages } = usePreferences();
  const { one } = messages.site;
  const [open, setOpen] = useState<number | null>(null);
  const close = useCallback(() => setOpen(null), []);
  return (
    <div className={styles.inside}>
      <ul className={own.drawings} aria-label={label}>
        {list.map((f, i) => (
          <li key={f.id}>
            <button type="button" aria-label={`${label} ${i + 1}`} onClick={() => setOpen(i)}>
              <Photo src={f.small ?? f.url} />
            </button>
          </li>
        ))}
      </ul>
      {open !== null ? <PhotoCard photos={list} at={open} onAt={setOpen} onClose={close} zoom={{ more: one.zoomIn, less: one.zoomOut }} /> : null}
    </div>
  );
}

/**
 * The page of one project (Part 6): built like the page of a property, the same on the website and in the panel of every role. What a role may do with it
 * comes from outside: `side`, `state` and `children`.
 */
export function ProjectLook({ project, panel = false, narrow = false, state, side, askPapers, children }: { project: LookedProject; panel?: boolean; /** In half a page: one column. */ narrow?: boolean; state?: ReactNode; /** The card beside it. */ side: ReactNode; /** Asking to see the land papers. */ askPapers?: ReactNode; /** The brochure, and what only some see. */ children?: ReactNode }) {
  const { messages, locale } = usePreferences();
  const t = messages.project;
  const Name = panel ? 'h2' : 'h1';
  const Title = panel ? 'h3' : 'h2';
  const of = (kind: ProjectFile['kind']) => project.files.filter((f) => f.kind === kind);
  const [plans, master, designs] = [of('PLAN'), of('MASTER'), of('DESIGN')];
  const facts: [string, string | null][] = [
    [t.what, kindsText(project, t)],
    [t.address, project.address],
    [t.reraNumber, project.rera],
  ];
  const ready = project.stage && project.stage !== 'READY' && project.readyBy ? readyText(project, t) : null;
  const known = facts.filter(([, value]) => value);
  return (
    <div className={[styles.split, panel && styles.panel, narrow && styles.narrow, panel && styles.sideFirst].filter(Boolean).join(' ')}>
      <div className={styles.main}>
        <Photos files={project.files} icon={SECTION_ICON.projects} />
        <section className={styles.head}>
          <div className={styles.name}>
            <div className={styles.badges}>
              {state}
              {project.stage ? <span className={styles.mode}>{t.stages[project.stage]}</span> : null}
            </div>
            <Name>{project.name ?? t.noName}</Name>
            <p className={styles.place}>
              <Icon path={SITE_ICON.pin} size={16} />
              {placeText(project, locale) || messages.property.noPlace}
            </p>
          </div>
          {project.from ? (
            <div className={styles.price}>
              <div>
                <p>{t.priceFrom}</p>
                <p>{priceText(project.from, messages.site.money)}</p>
              </div>
              {ready ? <span className={tile.by}>{ready}</span> : null}
            </div>
          ) : ready ? (
            <p className={own.ready}>{ready}</p>
          ) : null}
        </section>
        {known.length ? (
          <>
            <Title className={styles.title}>{t.details}</Title>
            <dl className={styles.facts}>
              {known.map(([label, value]) => (
                <div key={label} className={styles.long}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </>
        ) : null}
        {master.length ? (
          <Part sub={panel} icon={MASTER} title={t.master}>
            <Drawings list={master} label={t.master} />
          </Part>
        ) : null}
        {project.progress ? (
          <Part sub={panel} icon={PROGRESS_ICON} title={t.progress.title}>
            <ProgressPart progress={project.progress} />
          </Part>
        ) : null}
        {project.plots.length ? (
          <Part sub={panel} icon={KIND_ICON.PLOT} title={t.plotMap}>
            <PlotMap plots={project.plots} />
          </Part>
        ) : null}
        <ProjectUnits project={project} panel={panel} />
        {project.about ? (
          <Part sub={panel} icon={PAPER} title={t.about}>
            <p className={styles.words}>{project.about}</p>
          </Part>
        ) : null}
        {project.amenities.length ? (
          <Part sub={panel} icon={STAR} title={t.amenities}>
            <ul className={styles.amenities}>
              {project.amenities.map((a) => (
                <li key={a}>
                  <Icon path={SITE_ICON.tick} size={12} strokeWidth={3} />
                  {messages.property.amenity[a]}
                </li>
              ))}
            </ul>
          </Part>
        ) : null}
        {plans.length ? (
          <Part sub={panel} icon={PLAN} title={fill(t.plans, { n: plans.length })}>
            <Drawings list={plans} label={t.plan} />
          </Part>
        ) : null}
        {designs.length ? (
          <Part sub={panel} icon={CUBE} title={t.designs}>
            <Drawings list={designs} label={t.look3d} />
          </Part>
        ) : null}
        {project.papers?.length ? (
          <Part sub={panel} icon={PAPER} title={t.papers.title}>
            <PapersPart papers={project.papers}>{askPapers}</PapersPart>
          </Part>
        ) : null}
        {project.pin ? (
          <Part sub={panel} icon={SITE_ICON.pin} title={t.map}>
            <div className={own.map}>
              <MapOnTap>
                <PlaceMap pin={project.pin} panel={panel} />
              </MapOnTap>
              <a href={`https://www.google.com/maps/search/?api=1&query=${project.pin.lat},${project.pin.lng}`} target="_blank" rel="noreferrer">
                {messages.property.map.google}
                <Icon path={ICON.chevronRight} size={16} strokeWidth={2.4} />
              </a>
            </div>
          </Part>
        ) : null}
        {children}
      </div>
      {side ? <aside className={styles.side}>{side}</aside> : null}
    </div>
  );
}
