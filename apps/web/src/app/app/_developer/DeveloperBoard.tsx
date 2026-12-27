'use client';

import Link from 'next/link';
import { useCallback, useState } from 'react';
import { Badge } from '../../../components/Chip';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { priceText, rupees } from '../../../lib/money';
import { ADD_ICON, initials, SECTION_ICON } from '../../../lib/panel-nav';
import members from '../_admin/Members.module.css';
import { StatCard } from '../_admin/StatCard';
import { useRefresh } from '../_admin/useRefresh';
import { PAPER } from '../_agreement/AgreementsScreen';
import board from '../_board/Board.module.css';
import { NextVisits, SoldCard, UnitsCard } from '../_builder/CompanyBoard';
import styles from '../_builder/CompanyBoard.module.css';
import { STATE_TONE, visitText } from '../_enquiry/enquiry-types';
import { type LeadNumbers, leadState } from '../_leads/lead-types';
import { useMember } from '../member-context';
import type { DeveloperBoardData } from './board-types';
import { LAND_ICON } from './land-types';
import own from './Money.module.css';
import { RUPEE } from './money-types';

/** Coming back to Home shows it at once, then what is new (this tab, this login only). */
let kept: { memberId: string; data: DeveloperBoardData } | null = null;
const PEOPLE_SHOWN = 5;

/** The dashboard of a developer (P3; Phase 7.9): who waits for him, how many plots are left and how far the work is, his money, what was sold, who asked last. */
export function DeveloperBoard({ waits }: { waits: LeadNumbers | null }) {
  const { id } = useMember();
  const { messages } = usePreferences();
  const [data, setData] = useState<DeveloperBoardData | null>(kept && kept.memberId === id ? kept.data : null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    const res = await api<DeveloperBoardData>('/developer/dashboard');
    setFailed(!res.ok);
    if (!res.ok) return;
    kept = { memberId: id, data: res.data };
    setData(res.data);
  }, [id]);
  useRefresh(load);
  if (!data) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={4} label={messages.common.loading} />;
  return (
    <div className={styles.board}>
      <Today waits={waits} visits={data.visitsToday} next={data.next[0]?.at} />
      <div className={styles.two}>
        <div className={styles.column}>
          <UnitsCard data={data} title={messages.developerHome.plots} />
          <SoldCard sold={data.sold} report={messages.brokerReport.title} />
        </div>
        <div className={styles.column}>
          <MoneyCard money={data.money} />
          <Latest data={data} />
          <NextVisits visits={data.next} all="/app/enquiries" />
        </div>
      </div>
    </div>
  );
}

function Today({ waits, visits, next }: { waits: LeadNumbers | null; visits: number; /** The next visit from now on. */ next: string | undefined }) {
  const { developerHome: t, partner, builderHome } = usePreferences().messages;
  const { tabs } = partner;
  const others = waits?.others;
  const rows = [
    [tabs.buyers, SECTION_ICON.customers, waits?.waiting, '/app/enquiries'],
    [tabs.investors, RUPEE, others?.INVEST, '/app/enquiries?of=investors'],
    [tabs.owners, LAND_ICON, others?.LAND, '/app/enquiries?of=owners'],
    [tabs.land, SECTION_ICON.home, others?.SALE, '/app/enquiries?of=land'],
    [tabs.papers, PAPER, others?.PAPERS, '/app/enquiries?of=papers'],
  ] as const;
  return (
    <div className={`${members.stats} ${styles.today}`} data-three="">
      {rows.map(([label, icon, n, href]) => (
        <StatCard key={href} tone={n ? members.warn : members.ok} icon={icon} label={label} value={waits ? (n ?? 0) : undefined} sub={n ? t.waits : t.calm} href={href} />
      ))}
      <StatCard tone={members.info} icon={ADD_ICON.visit} label={builderHome.stats.today} value={visits} sub={next ? visitText(next) : t.calm} href="/app/enquiries" />
    </div>
  );
}

/** Of all projects together; the entries are on the page of each project. */
function MoneyCard({ money }: { money: DeveloperBoardData['money'] }) {
  const { messages } = usePreferences();
  const { developerHome: t, projectMoney: words, site } = messages;
  const short = (n: number) => priceText(n, site.money);
  const left = money ? money.in - money.out : 0;
  const over = money !== null && money.plan !== null && money.out > money.plan;
  return (
    <section className={styles.card} aria-label={t.money}>
      <div className={board.partHead}>
        <h2>{t.money}</h2>
        <Link href="/app/projects">{messages.projects.title}</Link>
      </div>
      {money ? (
        <>
          <p className={styles.big}>
            <b title={rupees(money.out)}>{short(money.out)}</b>
            {money.plan === null ? words.paid : fill(words.ofPlan, { p: short(money.plan) })}
          </p>
          {money.plan === null ? null : (
            <div className={own.meter} data-over={over || undefined} role="img" aria-label={`${Math.round((money.out / money.plan) * 100)}%`}>
              <i style={{ width: `${Math.min(100, (money.out / money.plan) * 100)}%` }} />
            </div>
          )}
          <dl className={own.pair}>
            <div>
              <dt>{words.came}</dt>
              <dd title={rupees(money.in)}>{short(money.in)}</dd>
            </div>
            <div data-minus={left < 0 || undefined}>
              <dt>{left < 0 ? words.short : words.left}</dt>
              <dd title={rupees(Math.abs(left))}>{short(Math.abs(left))}</dd>
            </div>
          </dl>
        </>
      ) : (
        <p className={board.nobody}>{t.noMoney}</p>
      )}
    </section>
  );
}

/** Buyers, investors and owners of land in one line of time. */
function Latest({ data }: { data: DeveloperBoardData }) {
  const { messages } = usePreferences();
  const { developerHome: t, builderHome, enquiry: e, partner, lead } = messages;
  const people = [
    ...data.latest.map((l) => ({ id: l.id, at: l.at, name: l.name, what: t.buyer, about: l.project.name ?? lead.projectShut, href: `/app/enquiries/${l.id}`, ...leadState(l, messages) })),
    ...data.partners.map((p) => ({ id: p.id, at: p.at, name: p.name, what: partner.person[p.kind], about: p.project?.name ?? null, href: `/app/enquiries/partner/${p.id}`, ...(p.fresh ? ({ tone: 'warn', text: e.fresh } as const) : { tone: STATE_TONE[p.status], text: e.states[p.status] }) })),
  ]
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, PEOPLE_SHOWN);
  return (
    <section className={board.part} aria-label={t.latest}>
      <div className={board.partHead}>
        <h2>{t.latest}</h2>
        {people.length > 0 ? <Link href="/app/enquiries">{builderHome.all}</Link> : null}
      </div>
      <ul className={board.people}>
        {people.length === 0 ? <li className={board.nobody}>{builderHome.noLatest}</li> : null}
        {people.map((p) => (
          <li key={p.id}>
            <Link href={p.href} className={board.person}>
              <span className={board.face} aria-hidden="true">
                {p.name ? initials(p.name) : '–'}
              </span>
              <span className={board.personText}>
                <b>{p.name ?? e.away}</b>
                <span>{[p.what, p.about].filter(Boolean).join(' · ')}</span>
              </span>
              <Badge tone={p.tone}>{p.text}</Badge>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
