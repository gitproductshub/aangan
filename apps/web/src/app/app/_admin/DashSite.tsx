'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Icon } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { fill } from '../../../i18n/config';
import { dayDate, indiaTime } from '../../../lib/date';
import { CROWN, MEGAPHONE } from '../../../lib/page-icons';
import { ADD_ICON } from '../../../lib/panel-nav';
import { nameIn } from '../_property/property-types';
import styles from './Dashboard.module.css';
import type { DashboardData } from './dashboard-types';
import { DashCard, FootLink, Seg } from './DashParts';
import { JoinedChart } from './JoinedChart';

/** Enquiries per day (DECISIONS.md "Dashboard: later cards", Leads; Phase 10.14): a card like "New members", 7 or 30 days. */
export function DashLeads({ data, wide }: { data: DashboardData | null; wide: boolean }) {
  const { messages } = usePreferences();
  const t = messages.dash;
  const [span, setSpan] = useState<'7' | '30'>('7');
  const days = data?.leads.slice(-Number(span)).map(({ day, leads }) => ({ day, members: leads }));
  const tabs = (
    <Seg
      label={t.askedDays}
      full={!wide}
      value={span}
      onChange={setSpan}
      options={[
        { value: '7', label: t.last7 },
        { value: '30', label: t.last30 },
      ]}
    />
  );
  return (
    <DashCard third title={t.asked} sub={fill(t.askedN, { n: days?.reduce((n, d) => n + d.members, 0) ?? '–' })} side={wide ? tabs : undefined}>
      {wide ? null : tabs}
      {days ? <JoinedChart days={days} by="day" label={t.askedChart} /> : <div className={styles.chart} />}
    </DashCard>
  );
}

const BANNERS = '/app/banner';
const EVENTS = '/app/events';
/** Banners and events that a visitor sees now or soon, a small list like "Who changed what", and how many places are featured (Phase 10.14). */
export function DashSite({ data }: { data: DashboardData | null }) {
  const { messages, locale } = usePreferences();
  const t = messages.dash;
  const site = data?.site;
  const line = (l: DashboardData['site']['first'][number]) => {
    if (l.kind === 'banner' || !l.startsAt || !l.endsAt) return t.banner;
    const begun = Date.parse(l.startsAt) <= Date.now();
    return `${t.event} · ${fill(begun ? t.nowOn : t.fromOn, { d: dayDate(indiaTime(begun ? l.endsAt : l.startsAt).day) })}`;
  };
  return (
    <DashCard third title={t.site} sub={fill(t.siteN, { b: site?.banners ?? '–', e: site?.events ?? '–' })}>
      {!site ? (
        <SkeletonList rows={4} label={messages.common.loading} />
      ) : (
        <>
          {site.first.length === 0 ? <p className={styles.none}>{t.noSite}</p> : null}
          <ul className={styles.changes}>
            {site.first.map((l) => (
              <li key={l.id}>
                <Link href={l.kind === 'banner' ? BANNERS : EVENTS} prefetch={false} className={styles.change}>
                  <span className={`${styles.face} ${styles.faceSmall}`} aria-hidden="true">
                    <Icon path={l.kind === 'banner' ? MEGAPHONE : ADD_ICON.visit} size={16} />
                  </span>
                  <span className={styles.changeText}>
                    <span className={styles.changeWhat}>
                      <b>{nameIn(l.title, locale)}</b>
                    </span>
                    <span className={styles.changeBy}>{line(l)}</span>
                  </span>
                </Link>
              </li>
            ))}
            {site.featured > 0 ? (
              <li>
                <Link href="/app/featured" prefetch={false} className={styles.change}>
                  <span className={`${styles.face} ${styles.faceSmall}`} aria-hidden="true">
                    <Icon path={CROWN} size={16} />
                  </span>
                  <span className={styles.changeText}>
                    <span className={styles.changeWhat}>
                      <b>{fill(t.featuredNow, { n: site.featured })}</b>
                    </span>
                    <span className={styles.changeBy}>{messages.featured.title}</span>
                  </span>
                </Link>
              </li>
            ) : null}
          </ul>
          {site.first.length === 0 ? <FootLink href={BANNERS} text={t.addBanner} /> : null}
        </>
      )}
    </DashCard>
  );
}
