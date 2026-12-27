'use client';

import Link from 'next/link';
import { useCallback, useState } from 'react';
import { Badge } from '../../../components/Chip';
import { Icon } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { priceText } from '../../../lib/money';
import { ADD_ICON, initials, SECTION_ICON } from '../../../lib/panel-nav';
import { Nothing } from '../_admin/ControlTable';
import control from '../_admin/ControlTable.module.css';
import members from '../_admin/Members.module.css';
import { StatCard } from '../_admin/StatCard';
import { useRefresh } from '../_admin/useRefresh';
import { PAPER } from '../_agreement/AgreementsScreen';
import board from '../_board/Board.module.css';
import reports from '../_board/Reports.module.css';
import { visitText } from '../_enquiry/enquiry-types';
import { leadState } from '../_leads/lead-types';
import { FORM_ICON } from '../_property/property-types';
import { onlyLooks, useMember } from '../member-context';
import { allOf, type CompanyBoardData, totalSold, type UnitCount } from './board-types';
import styles from './CompanyBoard.module.css';
import { SoldBars, soldText } from './SoldBars';

/** Coming back to Home shows it at once, then what is new (this tab, this login only). */
let kept: { memberId: string; data: CompanyBoardData } | null = null;

/** The dashboard of a builder's company (P2; Phase 6.9): what waits today, how many units are left, what was sold, who came last. Sales sees his own customers and no sums. */
export function CompanyBoard({ papers }: { /** Agreements that wait for the owner; null = somebody of the team. */ papers: number | null }) {
  const { id } = useMember();
  const { messages } = usePreferences();
  const [data, setData] = useState<CompanyBoardData | null>(kept && kept.memberId === id ? kept.data : null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    const res = await api<CompanyBoardData>('/builder/dashboard');
    setFailed(!res.ok);
    if (!res.ok) return;
    kept = { memberId: id, data: res.data };
    setData(res.data);
  }, [id]);
  useRefresh(load);
  if (!data) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={4} label={messages.common.loading} />;
  return (
    <div className={styles.board}>
      <Today data={data} papers={papers} />
      <div className={styles.two} data-one={data.sold ? undefined : ''}>
        <UnitsCard data={data} />
        {data.sold ? <SoldCard sold={data.sold} report={messages.builderReport.title} /> : null}
      </div>
      <div className={styles.two}>
        <Latest lines={data.latest} />
        <NextVisits visits={data.next} all="/app/visits" />
      </div>
    </div>
  );
}

function Today({ data: { customers, visitsToday, units }, papers }: { data: CompanyBoardData; papers: number | null }) {
  const { stats: t } = usePreferences().messages.builderHome;
  const sales = onlyLooks(useMember());
  const tone = (n: number) => (n > 0 ? members.warn : members.ok);
  return (
    <div className={`${members.stats} ${styles.today}`} data-two={sales || undefined}>
      <StatCard tone={tone(customers.waiting)} icon={SECTION_ICON.customers} label={t.fresh} value={customers.waiting} href="/app/enquiries" />
      <StatCard tone={members.info} icon={ADD_ICON.visit} label={t.today} value={visitsToday} href="/app/visits" />
      {sales ? null : <StatCard tone={tone(customers.notGiven)} icon={SECTION_ICON.enquiries} label={t.free} value={customers.notGiven} href="/app/enquiries?show=free" />}
      {sales ? null : papers === null ? <StatCard tone={members.info} icon={FORM_ICON.FLAT} label={t.units} value={units.free} href="/app/projects" /> : <StatCard tone={tone(papers)} icon={PAPER} label={t.papers} value={papers} href="/app/agreements" />}
    </div>
  );
}

const STATES = ['free', 'booked', 'sold'] as const;
const NAME = { free: 'AVAILABLE', booked: 'BOOKED', sold: 'SOLD' } as const;
function UnitBar({ units, small }: { units: UnitCount; small?: boolean }) {
  return (
    <span className={styles.bar} data-small={small || undefined} aria-hidden="true">
      {STATES.map((s) => (units[s] > 0 ? <i key={s} data-state={s} style={{ flexGrow: units[s] }} /> : null))}
    </span>
  );
}

/** How many are left, as one bar, then project by project; `done` = percent of the work of a developer's project (Phase 7.9). */
export function UnitsCard({ data: { units, projects, liveProjects }, title }: { data: Pick<CompanyBoardData, 'units' | 'liveProjects'> & { projects: (CompanyBoardData['projects'][number] & { done?: number | null })[] }; title?: string }) {
  const { messages } = usePreferences();
  const { builderHome: t, project, projects: words, developerHome } = messages;
  const name = title ?? t.units;
  const sales = onlyLooks(useMember());
  if (liveProjects === 0)
    return (
      <section className={styles.card} aria-label={name}>
        <Nothing
          icon={SECTION_ICON.projects}
          title={t.noLive}
          sub={sales ? t.noLiveSales : t.noLiveSub}
          action={
            sales ? undefined : (
              <Link href="/app/projects" className={control.add}>
                {words.title}
              </Link>
            )
          }
        />
      </section>
    );
  return (
    <section className={styles.card} aria-label={name}>
      <div className={board.partHead}>
        <h2>{name}</h2>
        <Link href="/app/projects">{liveProjects === 1 ? t.liveOne : fill(t.live, { n: liveProjects })}</Link>
      </div>
      <p className={styles.big}>
        <b>{units.free}</b> {fill(t.of, { n: allOf(units) })}
      </p>
      <UnitBar units={units} />
      <dl className={styles.legend}>
        {STATES.map((s) => (
          <div key={s}>
            <dt data-state={s}>{words.units.state[NAME[s]]}</dt>
            <dd>{units[s]}</dd>
          </div>
        ))}
      </dl>
      <ul className={styles.projects}>
        {projects.map((p) => (
          <li key={p.id}>
            <Link href={`/app/projects/${p.id}/units`}>
              <span className={styles.projectTop}>
                <b>{p.name ?? project.noName}</b>
                <span>{[p.done === null || p.done === undefined ? null : fill(developerHome.done, { n: p.done }), allOf(p) === 0 ? t.noUnits : fill(t.nFree, { n: p.free })].filter(Boolean).join(' · ')}</span>
              </span>
              {allOf(p) === 0 ? null : <UnitBar units={p} small />}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function SoldCard({ sold, report }: { sold: NonNullable<CompanyBoardData['sold']>; /** Name of the page with the whole year. */ report: string }) {
  const { messages } = usePreferences();
  const { builderHome: t, brokerReport } = messages;
  const [month, setMonth] = useState<string | null>(null);
  const one = sold.find((m) => m.month === month);
  const shown = one ?? totalSold(sold);
  return (
    <section className={styles.card} aria-label={t.sold}>
      <div className={board.partHead}>
        <h2>{t.sold}</h2>
        <Link href="/app/reports">{report}</Link>
      </div>
      {totalSold(sold).n === 0 ? (
        <Nothing icon={ADD_ICON.deal} title={t.soldNone} />
      ) : (
        <>
          <p className={styles.big}>
            <b>{shown.value > 0 ? priceText(shown.value, messages.site.money) : fill(t.nSold, { n: shown.n })}</b> {shown.value > 0 ? fill(t.nSold, { n: shown.n }) : null}
          </p>
          <div className={styles.months}>
            <SoldBars months={sold} chosen={month} onPick={setMonth} />
          </div>
          <p className={reports.tap}>{shown.noPrice > 0 && shown.value > 0 ? fill(t.noPrice, { n: shown.noPrice }) : one ? soldText(one, messages) : brokerReport.tap}</p>
        </>
      )}
    </section>
  );
}

function Latest({ lines }: { lines: CompanyBoardData['latest'] }) {
  const { messages } = usePreferences();
  const { builderHome: t, enquiry: e, lead } = messages;
  return (
    <section className={board.part} aria-label={t.latest}>
      <div className={board.partHead}>
        <h2>{t.latest}</h2>
        {lines.length > 0 ? <Link href="/app/enquiries">{t.all}</Link> : null}
      </div>
      <ul className={board.people}>
        {lines.length === 0 ? <li className={board.nobody}>{t.noLatest}</li> : null}
        {lines.map((l) => {
          const { tone, text } = leadState(l, messages);
          return (
            <li key={l.id}>
              <Link href={`/app/enquiries/${l.id}`} className={board.person}>
                <span className={board.face} aria-hidden="true">
                  {l.name ? initials(l.name) : '–'}
                </span>
                <span className={board.personText}>
                  <b>{l.name ?? e.away}</b>
                  <span>{l.project.name ?? lead.projectShut}</span>
                </span>
                <Badge tone={tone}>{text}</Badge>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function NextVisits({ visits, all }: { visits: CompanyBoardData['next']; all: string }) {
  const { messages } = usePreferences();
  const { builderHome: t, enquiry: e } = messages;
  return (
    <section className={board.part} aria-label={t.next}>
      <div className={board.partHead}>
        <h2>{t.next}</h2>
        {visits.length > 0 ? <Link href={all}>{t.all}</Link> : null}
      </div>
      <ul className={board.people}>
        {visits.length === 0 ? <li className={board.nobody}>{t.noNext}</li> : null}
        {visits.map((v) => (
          <li key={v.id}>
            <Link href={`/app/enquiries/${v.lead.id}`} className={board.person}>
              <span className={board.face} aria-hidden="true">
                <Icon path={ADD_ICON.visit} size={19} strokeWidth={1.9} />
              </span>
              <span className={board.personText}>
                <b>{v.lead.name ?? e.away}</b>
                <span>{[visitText(v.at), v.project].filter(Boolean).join(', ')}</span>
              </span>
              {v.state === 'ASKED' ? <Badge tone="warn">{e.visit.chip.ASKED}</Badge> : null}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
