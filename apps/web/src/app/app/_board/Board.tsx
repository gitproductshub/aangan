'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Badge } from '../../../components/Chip';
import { Icon, ICON } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { PropertyTile } from '../../../components/property/PropertyTile';
import { SkeletonList } from '../../../components/Skeleton';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { TALK } from '../../../lib/page-icons';
import { ADD_ICON, initials } from '../../../lib/panel-nav';
import { useMedia } from '../../../lib/useMedia';
import { AddText, Nothing } from '../_admin/ControlTable';
import control from '../_admin/ControlTable.module.css';
import { useRefresh } from '../_admin/useRefresh';
import { PHONE, WHATSAPP } from '../_enquiry/ContactLinks';
import { STATE_TONE, whatOf, whoText } from '../_enquiry/enquiry-types';
import { FORM_ICON } from '../_property/property-types';
import { useMember } from '../member-context';
import type { BoardData } from './board-types';
import styles from './Board.module.css';
import { Earnings, type View } from './Earnings';
import { type Reach, ReachCard, SHARE } from './ReachCard';

/** Coming back to Home shows it at once, then what is new (this tab, this login only). */
let kept: { memberId: string; view: View; data: BoardData } | null = null;

/** The dashboard of a broker, built like Home in the locked Panel-UI (Phase 5.9): commission that came, four quick buttons, four numbers, who asked last, and his property most people ask about. */
export function Board() {
  const { id } = useMember();
  const { messages } = usePreferences();
  const t = messages.brokerHome;
  const wide = useMedia('(min-width: 900px)');
  const before = kept?.memberId === id ? kept : null;
  const [view, setView] = useState<View>(before?.view ?? { period: 'month', year: null });
  const [data, setData] = useState<BoardData | null>(before?.data ?? null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reach, setReach] = useState<Reach | null>(null);
  const latest = useRef(view);
  useEffect(() => {
    latest.current = view;
  }, [view]);
  const load = useCallback(async () => {
    const res = await api<BoardData>(`/broker/dashboard?period=${view.period}${view.year ? `&year=${view.year}` : ''}`);
    // Meanwhile another time was tapped: only its own answer counts.
    if (latest.current !== view) return;
    setBusy(false);
    setFailed(!res.ok);
    if (!res.ok) return;
    kept = { memberId: id, view, data: res.data };
    setData(res.data);
  }, [view, id]);
  useRefresh(load);
  if (!data) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={4} label={messages.common.loading} />;
  const show = (next: View) => {
    if (next.period === view.period && next.year === view.year) return;
    setBusy(true);
    setView(next);
  };
  const quick: [string, string, Reach | null][] = [
    [t.quick.add, 'M12 5v14M5 12h14', null],
    [t.quick.call, PHONE, 'call'],
    [t.quick.whatsapp, WHATSAPP, 'whatsapp'],
    [t.quick.share, SHARE, 'share'],
  ];
  return (
    <div className={styles.page}>
      <Earnings data={data} view={view} wide={wide} busy={busy} onView={show} />
      <div className={styles.quick}>
        {quick.map(([name, icon, what]) => {
          const inside = (
            <>
              <span className={styles.quickIcon}>
                <Icon path={icon} size={21} strokeWidth={1.9} />
              </span>
              <span className={styles.quickName}>{name}</span>
              <Icon path={ICON.chevronRight} size={16} strokeWidth={2} />
            </>
          );
          return what ? (
            <button key={name} type="button" onClick={() => setReach(what)}>
              {inside}
            </button>
          ) : (
            <Link key={name} href="/app/listings/add">
              {inside}
            </Link>
          );
        })}
      </div>
      <Numbers stats={data.stats} />
      <div className={styles.two}>
        <Recent lines={data.recent} />
        <Top top={data.top} />
      </div>
      {reach ? <ReachCard what={reach} onClose={() => setReach(null)} /> : null}
    </div>
  );
}

const STATS = [
  ['enquiries', TALK],
  ['visits', ADD_ICON.visit],
  ['listings', FORM_ICON.OTHER],
  ['deals', 'M5 12l5 5l10-10'],
] as const;

function Numbers({ stats }: Pick<BoardData, 'stats'>) {
  const t = usePreferences().messages.brokerHome;
  return (
    <div className={styles.stats}>
      {STATS.map(([key, icon]) => {
        const [now, before] = stats[key];
        const more = now - before;
        return (
          <div key={key} className={styles.stat}>
            <div className={styles.statTop}>
              <span>
                <Icon path={icon} size={20} strokeWidth={1.9} />
              </span>
              {more === 0 ? null : (
                <span className={styles.delta} data-less={more < 0 || undefined} role="img" aria-label={fill(more > 0 ? t.more : t.less, { n: Math.abs(more) })}>
                  {more > 0 ? `+${more}` : `−${-more}`}
                </span>
              )}
            </div>
            <b>{now}</b>
            <p>{t.stats[key]}</p>
          </div>
        );
      })}
    </div>
  );
}

function Recent({ lines }: { lines: BoardData['recent'] }) {
  const { messages, locale } = usePreferences();
  const t = messages.brokerHome;
  const e = messages.enquiry;
  return (
    <section className={styles.part} aria-label={t.recent}>
      <div className={styles.partHead}>
        <h2>{t.recent}</h2>
        {lines.length > 0 ? <Link href="/app/enquiries">{t.all}</Link> : null}
      </div>
      <ul className={styles.people}>
        {lines.length === 0 ? <li className={styles.nobody}>{t.noRecent}</li> : null}
        {lines.map((l) => (
          <li key={l.id}>
            <Link href={`/app/enquiries/${l.id}`} className={styles.person}>
              <span className={styles.face} aria-hidden="true">
                {l.name ? initials(l.name) : '–'}
              </span>
              <span className={styles.personText}>
                <b>{whoText(l, e)}</b>
                <span>{l.property ? whatOf(l.property, messages, locale) : e.noProperty}</span>
              </span>
              {l.waits ? (
                <Badge tone="off">{e.waits.chip}</Badge>
              ) : l.fresh ? (
                <Badge tone="warn">{e.fresh}</Badge>
              ) : l.visit && l.visit.state !== 'OFF' ? (
                <Badge tone="info">{t.visit}</Badge>
              ) : l.status ? (
                <Badge tone={STATE_TONE[l.status]}>{e.states[l.status]}</Badge>
              ) : null}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Top({ top }: Pick<BoardData, 'top'>) {
  const { messages } = usePreferences();
  const t = messages.brokerHome;
  return (
    <section className={styles.part} aria-label={t.top}>
      <div className={styles.partHead}>
        <h2>{t.top}</h2>
      </div>
      <div className={styles.top}>
        {top ? (
          <>
            <PropertyTile line={top.property} href={`/app/listings/${top.property.id}`} />
            <div className={styles.chips}>
              <Link href={`/app/enquiries?property=${top.property.id}`}>{fill(t.asked, { n: top.enquiries })}</Link>
              <Link href="/app/customers">{fill(t.shown, { n: top.visits })}</Link>
            </div>
          </>
        ) : (
          <div className={styles.people}>
            <Nothing
              icon={FORM_ICON.OTHER}
              title={t.noTop}
              action={
                <Link href="/app/listings/add" className={control.add}>
                  <AddText text={messages.property.add} />
                </Link>
              }
            />
          </div>
        )}
      </div>
    </section>
  );
}
