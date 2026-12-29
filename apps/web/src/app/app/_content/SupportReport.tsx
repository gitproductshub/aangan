'use client';

import { type ReactNode, useCallback, useState } from 'react';
import { REPORT_DAYS, type ReportDays } from '@aangan/validation';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { fill } from '../../../i18n/config';
import type { Messages } from '../../../i18n/messages';
import { api } from '../../../lib/api';
import { dateText } from '../../../lib/date';
import { REPORT } from '../../../lib/page-icons';
import { initials } from '../../../lib/panel-nav';
import { type Column, ControlCard, ControlTable, ControlTabs, NameCell, Nothing, useControlTable } from '../_admin/ControlTable';
import { useRefresh } from '../_admin/useRefresh';
import book from '../_customers/Customers.module.css';
import styles from './Content.module.css';

/** GET /support-reports (apps/api/src/support-content/support-reports.service.ts). */
interface Work {
  solved: number;
  answers: number;
  minutes: number | null;
  late: number;
  rated: number;
  stars: number | null;
  decided: number;
}
interface Person extends Work {
  id: string;
  name: string;
  open: number;
}
interface Time extends Work {
  day: string;
  came: number;
  complaints: number;
}
interface Problem {
  what: 'KIND' | 'PAGE' | 'ERROR';
  name: string;
  n: number;
  before: number;
}
export interface SupportReportData {
  all: boolean;
  me: Person | null;
  people: Person[];
  problems: Problem[];
  times: Time[];
}
type Words = Messages['supportReport'];

/** "35 min", "2 h 10 min", "1 day 3 h". */
export function spanText(t: Words, minutes: number | null): string {
  if (minutes === null) return '–';
  const [days, hours, rest] = [Math.floor(minutes / 1440), Math.floor((minutes % 1440) / 60), minutes % 60];
  const parts = days > 0 ? [fill(t.d, { n: days }), hours && fill(t.h, { n: hours })] : hours > 0 ? [fill(t.h, { n: hours }), rest && fill(t.min, { n: rest })] : [fill(t.min, { n: rest })];
  return parts.filter(Boolean).join(' ');
}
const starsText = (stars: number | null) => (stars === null ? '–' : `${stars.toFixed(1)} ★`);

/** The sum of days or weeks; averages count each answer once. */
function sumOf(rows: Work[]): Work {
  const sum = (key: 'solved' | 'answers' | 'late' | 'rated' | 'decided') => rows.reduce((n, r) => n + r[key], 0);
  const [answers, rated] = [sum('answers'), sum('rated')];
  return {
    solved: sum('solved'),
    answers,
    minutes: answers ? Math.round(rows.reduce((n, r) => n + (r.minutes ?? 0) * r.answers, 0) / answers) : null,
    late: sum('late'),
    rated,
    stars: rated ? rows.reduce((n, r) => n + (r.stars ?? 0) * r.rated, 0) / rated : null,
    decided: sum('decided'),
  };
}

/** Staff > "Reports" (P7 "Quality aur reports"; Phase 9.10): his own work first; the lead and the Analyst also the team, what is asked most, and day by day. */
export function SupportReport() {
  const { messages } = usePreferences();
  const t = messages.supportReport;
  const wide = useControlTable();
  const [days, setDays] = useState<ReportDays>(7);
  const [data, setData] = useState<{ days: ReportDays; report: SupportReportData } | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    const res = await api<SupportReportData>(`/support-reports?days=${days}`);
    setFailed(!res.ok);
    if (res.ok) setData({ days, report: res.data });
  }, [days]);
  useRefresh(load);
  const report = data?.days === days ? data.report : null;
  const period = (
    <div className={styles.period}>
      <ControlTabs label={t.period} value={String(days)} onChange={(value) => setDays(Number(value) as ReportDays)} options={REPORT_DAYS.map((n) => ({ value: String(n), label: fill(t.days, { n }) }))} />
    </div>
  );
  if (!report) {
    return (
      <div className={styles.report}>
        {period}
        {failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={4} label={messages.common.loading} />}
      </div>
    );
  }
  const { me, people, problems, times } = report;
  const came = times.reduce((n, r) => n + r.came, 0);
  const team = sumOf(times);
  const quiet = report.all && came + team.solved + team.answers + team.decided === 0;
  return (
    <div className={styles.report}>
      {period}
      {me ? <Numbers title={t.mine} work={me} first={[t.open, me.open]} /> : null}
      {quiet ? (
        <div className={book.card}>
          <Nothing icon={REPORT} title={t.none} sub={t.noneSub} />
        </div>
      ) : report.all ? (
        <>
          <Numbers title={t.team} work={team} first={[t.came, came]} />
          <People people={people} wide={wide} />
          <div className={styles.two}>
            <Problems problems={problems} />
            <Times times={times} weekly={days === 90} wide={wide} />
          </div>
        </>
      ) : null}
      <p className={styles.note}>{t.note}</p>
    </div>
  );
}

function Numbers({ title, work, first }: { title: string; work: Work; first: [string, number] }) {
  const t = usePreferences().messages.supportReport;
  return (
    <section className={`${book.card} ${styles.numbers}`} aria-label={title}>
      <h2>{title}</h2>
      <dl>
        <div>
          <dt>{first[0]}</dt>
          <dd>{first[1]}</dd>
        </div>
        <div>
          <dt>{t.solved}</dt>
          <dd>{work.solved}</dd>
        </div>
        <div>
          <dt>{t.answer}</dt>
          <dd>
            {spanText(t, work.minutes)}
            {work.answers > 0 ? <small className={work.late > 0 ? styles.late : undefined}>{work.late > 0 ? fill(t.lateOf, { n: work.late, all: work.answers }) : t.inTime}</small> : null}
          </dd>
        </div>
        <div>
          <dt>{t.stars}</dt>
          <dd>
            {starsText(work.stars)}
            {work.rated > 0 ? <small>{fill(t.rated, { n: work.rated })}</small> : null}
          </dd>
        </div>
        <div>
          <dt>{t.decided}</dt>
          <dd>{work.decided}</dd>
        </div>
      </dl>
    </section>
  );
}

function People({ people, wide }: { people: Person[]; wide: boolean }) {
  const t = usePreferences().messages.supportReport;
  if (people.length === 0) return null;
  if (wide) {
    const columns: Column<Person>[] = [
      { label: t.who, cell: (p) => <NameCell mark={initials(p.name)} name={p.name} /> },
      { label: t.open, width: 130, cell: (p) => p.open },
      { label: t.solved, width: 130, cell: (p) => <b>{p.solved}</b> },
      { label: t.answer, width: 210, cell: (p) => spanText(t, p.minutes) },
      { label: t.late, width: 120, cell: (p) => (p.late > 0 ? <span className={styles.late}>{p.late}</span> : p.late) },
      { label: t.stars, width: 130, cell: (p) => starsText(p.stars) },
      { label: t.decided, width: 170, cell: (p) => p.decided },
    ];
    return (
      <ControlCard head={<h2 className={styles.title}>{t.people}</h2>}>
        <ControlTable list={{ items: people, failed: false, load: () => undefined }} columns={columns} empty={{ icon: REPORT, title: t.none }} />
      </ControlCard>
    );
  }
  return (
    <section className={book.card} aria-label={t.people}>
      <h2 className={styles.head}>{t.people}</h2>
      <ul className={styles.lines}>
        {people.map((p) => (
          <li key={p.id}>
            <span>
              <b>{p.name}</b>
              <small>{fill(t.answerLine, { m: spanText(t, p.minutes) })}</small>
              <small>{fill(t.openLine, { n: p.open, d: p.decided })}</small>
            </span>
            <span>
              <b>{fill(t.solvedLine, { n: p.solved })}</b>
              <small>{starsText(p.stars)}</small>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Problems({ problems }: { problems: Problem[] }) {
  const { messages } = usePreferences();
  const t = messages.supportReport;
  const part = (what: Problem['what'], name: (p: Problem) => string, title?: string): ReactNode => {
    const rows = problems.filter((p) => p.what === what);
    const most = Math.max(1, ...rows.map((r) => r.n));
    return rows.length === 0 ? null : (
      <>
        {title ? <h3 className={styles.part}>{title}</h3> : null}
        <ul className={styles.most}>
          {rows.map((p) => (
            <li key={p.name}>
              <span>{name(p)}</span>
              <span>
                <b>{p.n}</b> <small>{fill(t.before, { n: p.before })}</small>
              </span>
              <i aria-hidden="true">
                <b style={{ width: `${Math.max(3, Math.round((p.n / most) * 100))}%` }} />
              </i>
            </li>
          ))}
        </ul>
      </>
    );
  };
  return (
    <section className={book.card} aria-label={t.most}>
      <h2 className={styles.head}>{t.most}</h2>
      {problems.length === 0 ? <p className={styles.quiet}>{t.mostNone}</p> : null}
      {part('KIND', (p) => (messages.support.kinds as Record<string, string>)[p.name] ?? p.name)}
      {part('PAGE', (p) => p.name, t.pages)}
      {part('ERROR', (p) => p.name, t.errors)}
    </section>
  );
}

function Times({ times, weekly, wide }: { times: Time[]; weekly: boolean; wide: boolean }) {
  const t = usePreferences().messages.supportReport;
  const title = weekly ? t.byWeek : t.byDay;
  const dayOf = (r: Time) => (weekly ? fill(t.weekFrom, { d: dateText(r.day) }) : dateText(r.day));
  if (wide) {
    const columns: Column<Time & { id: string }>[] = [
      { label: weekly ? t.week : t.day, cell: (r) => <b>{dateText(r.day)}</b> },
      { label: t.came, width: 130, cell: (r) => r.came },
      { label: t.solved, width: 100, cell: (r) => r.solved },
      { label: t.answer, width: 200, cell: (r) => spanText(t, r.minutes) },
      { label: t.stars, width: 100, cell: (r) => starsText(r.stars) },
      { label: t.complaints, width: 120, cell: (r) => r.complaints },
    ];
    return (
      <ControlCard head={<h2 className={styles.title}>{title}</h2>}>
        <ControlTable low list={{ items: times.map((r) => ({ ...r, id: r.day })), failed: false, load: () => undefined }} columns={columns} empty={{ icon: REPORT, title: t.none }} />
      </ControlCard>
    );
  }
  return (
    <section className={book.card} aria-label={title}>
      <h2 className={styles.head}>{title}</h2>
      <ul className={styles.lines}>
        {times.map((r) => (
          <li key={r.day}>
            <span>
              <b>{dayOf(r)}</b>
              <small>{fill(t.answerLine, { m: spanText(t, r.minutes) })}</small>
            </span>
            <span>
              <b>{fill(t.cameLine, { n: r.came, s: r.solved })}</b>
              <small>{fill(t.complaintLine, { n: r.complaints })}</small>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
