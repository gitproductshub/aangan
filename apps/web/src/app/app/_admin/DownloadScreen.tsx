'use client';

import { DOWNLOAD_KINDS, type DownloadKind } from '@aangan/validation';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '../../../components/Button';
import { Icon, ICON } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { OptionGroup } from '../../../components/OptionGroup';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SelectBox } from '../../../components/SelectBox';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { addDays, dayDate, todayDay } from '../../../lib/date';
import { numberText } from '../../../lib/money';
import { CLOCK, FLAG, PAPER, TALK } from '../../../lib/page-icons';
import { SECTION_ICON } from '../../../lib/panel-nav';
import { bookOf, saveFile } from '../../../lib/sheet';
import help from '../_help/Help.module.css';
import settings from '../Settings.module.css';
import { FromTo, type Range, type View } from './Calendar';
import { useControlTable } from './ControlTable';
import { CALENDAR, pickerTitle } from './DashTop';
import styles from './Download.module.css';
import { type DownloadRows, type FileCell, sheetOf } from './download-rows';
import look from './Listings.module.css';
import { MEMBER_ROLES, type MemberRole } from './member-types';
import { PopCard } from './PopCard';
import { ReasonDialog } from './ReasonDialog';

const ICONS: Record<DownloadKind, string> = { members: SECTION_ICON.members, listings: SECTION_ICON.home, projects: SECTION_ICON.projects, leads: TALK, agreements: PAPER, tickets: SECTION_ICON.tickets, complaints: FLAG, changes: CLOCK };
const SPANS = ['month', 'last', 'year', 'days'] as const;
type Span = (typeof SPANS)[number];
function rangeOf(span: Exclude<Span, 'days'>): Range {
  const today = todayDay();
  const first = `${today.slice(0, 7)}-01`;
  if (span === 'year') return { from: `${today.slice(0, 4)}-01-01`, to: today };
  if (span === 'month') return { from: first, to: today };
  const to = addDays(first, -1);
  return { from: `${to.slice(0, 7)}-01`, to };
}
interface Printed {
  title: string;
  sheet: FileCell[][];
}

/** Aangan control > "Download data" (P1 "Data export (Excel / PDF)"; Phase 10.14): one list of a stretch of time. The file is made here, in the browser. */
export function DownloadScreen() {
  const { messages, locale } = usePreferences();
  const t = messages.download;
  const wide = useControlTable();
  const toast = useToast();
  const [what, setWhat] = useState<DownloadKind>('members');
  const [role, setRole] = useState<MemberRole | ''>('');
  const [span, setSpan] = useState<Span>('month');
  const [range, setRange] = useState<Range>(() => rangeOf('month'));
  const [kind, setKind] = useState<'excel' | 'pdf'>('excel');
  const [picking, setPicking] = useState<{ view: View; begun: boolean } | null>(null);
  const [asking, setAsking] = useState(false);
  const [paper, setPaper] = useState<Printed | null>(null);
  const [found, setFound] = useState<{ of: string; count: number; most: number } | null>(null);
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  const daysButton = useRef<HTMLButtonElement>(null);

  const choice = { what, ...range, ...(what === 'members' && role && { role }) };
  const query = new URLSearchParams(choice).toString();
  useEffect(() => {
    let left = false;
    void api<{ count: number; most: number }>(`/admin/download?${query}`).then((res) => {
      if (left) return;
      setFailed(!res.ok);
      if (res.ok) setFound({ of: query, ...res.data });
    });
    return () => {
      left = true;
    };
  }, [query, tries]);
  // The paper stands in the page only now: then it is printed, or kept as a PDF.
  useEffect(() => {
    if (paper) window.print();
  }, [paper]);

  const now = found?.of === query ? found : null;
  const linesOf = (n: number) => (n === 1 ? t.oneLine : fill(t.lines, { n: numberText(n) }));
  const days = { a: dayDate(range.from), b: dayDate(range.to) };
  const title = [t.kinds[what], what === 'members' && role ? messages.panel.role[role] : ''].filter(Boolean).join(', ');
  const pickSpan = (to: Span) => {
    if (to === 'days') return setPicking({ view: 'days', begun: false });
    setSpan(to);
    setRange(rangeOf(to));
  };
  const closeDays = () => setPicking(null);
  const make = async (rows: DownloadRows[DownloadKind]) => {
    setAsking(false);
    const sheet = sheetOf(what, rows, messages, locale);
    if (kind === 'pdf') return setPaper({ title: `${messages.agreement.aangan}: ${title}, ${fill(t.span, days)}`, sheet });
    saveFile(await bookOf([{ name: t.kinds[what], rows: sheet }]), `aangan-${what}-${range.from}-${range.to}.xlsx`);
    toast(t.done);
  };

  return (
    <div className={look.limits}>
      <section className={settings.card} aria-label={t.what}>
        <p className={settings.heading}>{t.what}</p>
        <div role="group" aria-label={t.what} className={styles.tiles}>
          {DOWNLOAD_KINDS.map((k) => (
            <button key={k} type="button" aria-pressed={k === what} className={styles.tile} onClick={() => setWhat(k)}>
              <span className={styles.icon}>
                <Icon path={ICONS[k]} size={18} />
              </span>
              {t.kinds[k]}
            </button>
          ))}
        </div>
        <p className={`${settings.sub} ${styles.never}`}>{t.never}</p>
      </section>
      <section className={settings.card} aria-label={title}>
        <p className={settings.heading}>{t.when}</p>
        <div role="group" aria-label={t.when} className={styles.spans}>
          {SPANS.map((s) => (
            <button key={s} ref={s === 'days' ? daysButton : undefined} type="button" aria-pressed={s === span} aria-expanded={s === 'days' ? picking !== null : undefined} className={styles.span} onClick={() => pickSpan(s)}>
              {s === 'days' ? <Icon path={CALENDAR} size={16} /> : null}
              {t.spans[s]}
            </button>
          ))}
        </div>
        {what === 'members' ? (
          <>
            <p className={settings.heading}>{t.whom}</p>
            <SelectBox className={styles.role} label={t.whom} text={role ? messages.panel.role[role] : t.everyone} value={role} options={[{ value: '', label: t.everyone }, ...MEMBER_ROLES.map((r) => ({ value: r, label: messages.panel.role[r] }))]} onChange={(r) => setRole(r as MemberRole | '')} />
          </>
        ) : null}
        <p className={settings.heading}>{t.as}</p>
        <OptionGroup label={t.as} value={kind} onChange={setKind} options={(['excel', 'pdf'] as const).map((value) => ({ value, label: t[value] }))} />
        {failed ? <LoadFailed onRetry={() => setTries(tries + 1)} /> : <div className={styles.found} role="status">
          <b>{now ? (now.count === 0 ? t.none : now.count > now.most ? fill(t.many, { n: numberText(now.most) }) : linesOf(now.count)) : messages.common.loading}</b>
          <span>
            {title}, {fill(t.span, days)}
          </span>
        </div>}
        <Button fullWidth disabled={!now || now.count === 0 || now.count > now.most} onClick={() => setAsking(true)}>
          {t.go}
        </Button>
        <p className={`${settings.sub} ${styles.care}`}>{t.care}</p>
        <Link href="/app/settings/activity?of=team" className={`${settings.row} ${settings.link}`}>
          {messages.activity.title}
          <Icon path={ICON.chevronRight} size={16} />
        </Link>
      </section>
      {picking ? (
        <PopCard title={pickerTitle(messages.dash, picking.view, true)} head={!wide} wide={wide} anchor={daysButton} side="right" begun={picking.begun} onClose={closeDays}>
          <FromTo
            range={range}
            view={picking.view}
            onView={(view) => setPicking({ ...picking, view })}
            onBegin={() => setPicking({ ...picking, begun: true })}
            onShow={(to) => {
              setSpan('days');
              setRange(to);
              closeDays();
            }}
            onClear={() => {
              pickSpan('month');
              closeDays();
            }}
          />
        </PopCard>
      ) : null}
      {asking && now ? <ReasonDialog title={fill(t.ask, { w: title })} sub={fill(t.askSub, { n: linesOf(now.count), ...days })} button={t.go} send={(reason) => api<{ rows: DownloadRows[DownloadKind] }>('/admin/download', { method: 'POST', body: { ...choice, reason } })} onClose={() => setAsking(false)} onDone={({ rows }) => void make(rows)} /> : null}
      {/* Beside the app: the only thing a printer gets (Help.module.css). */}
      {paper ? createPortal(<Paper {...paper} />, document.body) : null}
    </div>
  );
}

function Paper({ title, sheet: [head = [], ...rows] }: Printed) {
  const text = (c: FileCell) => (typeof c === 'number' ? numberText(c) : c);
  return (
    <div className={`${help.printed} ${styles.paper}`} aria-hidden="true">
      <h1>{title}</h1>
      <table>
        <thead>
          <tr>
            {head.map((c, i) => (
              <th key={i}>{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, at) => (
                <td key={at}>{text(c)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
