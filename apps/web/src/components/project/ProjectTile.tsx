'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { SITE_ICON } from '../../app/(site)/_site/site-icons';
import { fill } from '../../i18n/config';
import { priceText } from '../../lib/money';
import { SECTION_ICON } from '../../lib/panel-nav';
import { Icon, ICON } from '../icons';
import { usePreferences } from '../PreferencesProvider';
import { Photo } from '../property/Photo';
import styles from '../property/Tile.module.css';
import { kindsText, placeText, type ProjectTileLine, readyText } from './project-look';

/** The short card of a project: the card of a property (Website-LOCKED.dc.html), the same on the website and in every panel (Part 6). A panel adds how an own one stands (`state`). */
export function ProjectTile({ line, href, corner, state, note }: { line: ProjectTileLine; /** Left out = there is no page to open (what a demo sees of the network). */ href?: string; corner?: ReactNode; state?: ReactNode; /** Stands there as long as it is not known when it is ready. */ note?: string }) {
  const { messages, locale } = usePreferences();
  const { site, project: t, property } = messages;
  const last = (line.stage === 'READY' ? null : readyText(line, t)) ?? note;
  const kind = <Icon path={SECTION_ICON.projects} size={44} strokeWidth={1.4} />;
  const inside = (
    <>
      <span className={styles.picture}>
          {line.cover ? <Photo src={line.cover} instead={kind} /> : kind}
          {line.stage ? <span className={styles.badge}>{t.stages[line.stage]}</span> : null}
          {state ? <span className={styles.state}>{state}</span> : null}
        </span>
        <span className={styles.cardBody}>
          <span className={styles.cardTop}>
            <span>{line.name ?? t.noName}</span>
            {line.from ? <span className={styles.price}>{fill(t.from, { p: priceText(line.from, site.money) })}</span> : null}
          </span>
          <span className={styles.place}>{placeText(line, locale) || property.noPlace}</span>
          <span className={styles.cardLine} />
          <span className={styles.facts}>
            <span>{line.type ? t.types[line.type] : kindsText(line, t)}</span>
            {last ? <span className={styles.by}>{last}</span> : null}
          </span>
          {href ? (
            <span className={styles.view}>
              <span>
                <Icon path={SITE_ICON.eye} size={16} strokeWidth={2.2} />
                <span className={styles.onPhone}>{site.viewDetails}</span>
                <span className={styles.onWebText}>{site.viewDetailsWeb}</span>
              </span>
              <span className={styles.round}>
                <Icon path={ICON.chevronRight} size={14} strokeWidth={2.6} />
              </span>
            </span>
          ) : null}
        </span>
    </>
  );
  return (
    <div className={styles.box}>
      {href ? (
        <Link href={href} className={styles.card} prefetch={false}>
          {inside}
        </Link>
      ) : (
        <div className={styles.card}>{inside}</div>
      )}
      {corner ? <div className={styles.corner}>{corner}</div> : null}
    </div>
  );
}
