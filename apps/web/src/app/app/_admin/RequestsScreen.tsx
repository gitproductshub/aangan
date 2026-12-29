'use client';

import Link from 'next/link';
import { type ReactNode, useState } from 'react';
import { Button } from '../../../components/Button';
import { Badge, type BadgeTone } from '../../../components/Chip';
import { Icon } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import type { Messages } from '../../../i18n/messages';
import { api } from '../../../lib/api';
import { initials } from '../../../lib/panel-nav';
import { ControlLines } from './ControlLines';
import lines from './ControlLines.module.css';
import { CityCell, type Column, ControlCard, ControlTable, ControlTabs, NameCell, RowButton, TICK, useControlTable } from './ControlTable';
import control from './ControlTable.module.css';
import type { MemberRequest, PhoneChangeRow, ReraRow } from './control-types';
import { Fact, InfoCard, type State, StateLine } from './InfoCard';
import { RoleAndCity } from './MemberRows';
import { STATE_TONE, whenText } from './member-types';
import { LateChip } from './ListTools';
import members from './Members.module.css';
import records from './Records.module.css';
import { ARROW as ARROW_RIGHT, CLOCK } from './MembersTop';
import { nameIn } from '../_property/property-types';
import { useMember } from '../member-context';
import { ReraNumber } from '../ReraNumber';
import { ReasonDialog } from './ReasonDialog';
import { FIRST, type Place, useList } from './useList';
import { useOpenItem } from './useOpenItem';

type Ask = 'approve' | 'refuse' | 'remove' | 'again';
/** Yes: no reason is asked. */
const isYes = (what: Ask) => what === 'approve' || what === 'again';
/** The words and lines that differ between a phone number and a RERA number. */
interface Kind<T> {
  /** /admin/<path>, /admin/<path>/<id>/approve ... */
  path: string;
  t: Messages['phones'] | Messages['rera'];
  /** The numbers in the card: label and value. */
  numbers: (row: T) => [string, ReactNode][];
  /** The same on one line of the phone's list. */
  short: (row: T) => ReactNode;
  /** Another account has the number: approve stays off (else only the red line). */
  strict?: boolean;
  outcome: (row: T) => State | null;
  approveSub: (row: T) => string;
  /** Staff see a phone number short: `POST /admin/<path>/<id>/number` gives it in full, and is written down (Phase 9.1). */
  full?: (row: T, got: PhoneNumbers) => T;
  /** The requests of the test accounts are a list of their own, behind a button. */
  tests?: boolean;
  /** What can still be done with a decided request. */
  later?: (row: T) => 'remove' | 'again' | null;
  /** The columns on a computer, made of the parts both kinds share. */
  columns: (part: Parts<T>) => Column<T>[];
}
/** What "Show number" gives: of a phone change both, of a shop its one. */
interface PhoneNumbers {
  oldPhone?: string;
  newPhone?: string;
  phone?: string;
}
interface Parts<T> {
  /** `sub`: the role stands under the name. */
  member: (width?: number, sub?: boolean) => Column<T>;
  role: (width: number) => Column<T>;
  city: (width: number) => Column<T>;
  number: (label: string, width: number, text: (row: T) => ReactNode) => Column<T>;
  /** A phone number, for staff short with "Show number" under it. */
  phone: (label: string, width: number, text: (row: T) => ReactNode) => Column<T>;
  asked: (width: number) => Column<T>;
  decided: (width: number) => Column<T>[];
  status: (width: number) => Column<T>;
}

/** From the to-do card of Home: `open` = this request's card is open; `late` = on a phone only what waits a day or longer. */
interface Start {
  open?: string;
  late?: boolean;
}

/** Requests of members that Super Admin, or staff with the right, answers with yes or no, Waiting and Decided: a table on a computer, lines on a phone. */
function RequestsScreen<T extends MemberRequest>({ kind, open, late }: { kind: Kind<T> } & Start) {
  const { messages } = usePreferences();
  const { t } = kind;
  const c = messages.phones;
  const a = messages.admin;
  const toast = useToast();
  const [view, setView] = useState<'waiting' | 'decided'>('waiting');
  const [place, setPlace] = useState<Place>(FIRST);
  const [asking, setAsking] = useState<{ row: T; what: Ask } | null>(null);
  /** The request in the card: tapped on a phone, or named by the address (`open`, a line of the dashboard). */
  const [shown, setShown] = useState<T | null>(null);
  const wide = useControlTable();
  const [lateOnly, setLateOnly] = useState(late);
  const [test, setTest] = useState(false);
  const onlyLate = lateOnly && !wide && view === 'waiting';
  useOpenItem<T>(open ? `/admin/${kind.path}?only=${encodeURIComponent(open)}` : null, setShown);
  const { role } = useMember();
  /** The numbers staff asked for, only as long as this page is open. */
  const [got, setGot] = useState<Record<string, PhoneNumbers>>({});
  const { full } = kind;
  const seen = (r: T): T => (full && got[r.id] ? full(r, got[r.id]!) : r);
  const show = (r: T) =>
    full && role === 'STAFF' && !got[r.id] ? (
      <button
        type="button"
        className={control.showNumber}
        aria-label={`${messages.staffPanel.showNumber}: ${r.fullName}`}
        onClick={() => void api<PhoneNumbers>(`/admin/${kind.path}/${r.id}/number`, { method: 'POST' }).then((res) => (res.ok ? setGot((old) => ({ ...old, [r.id]: res.data })) : void list.load()))}
      >
        {messages.staffPanel.showNumber}
      </button>
    ) : null;
  const list = useList<T>(`/admin/${kind.path}?view=${view}${onlyLate ? '&late=1' : ''}${test ? '&test=1' : ''}`, place, setPlace);
  const r = 'remove' in t ? t : messages.rera;
  const words: Record<Ask, { button: string; title: string; sub: (row: T) => string; done: string }> = {
    approve: { button: c.approve, title: t.approveTitle, sub: kind.approveSub, done: c.approved },
    refuse: { button: c.refuse, title: t.refuseTitle, sub: () => c.refuseSub, done: c.refused },
    remove: { button: r.remove, title: r.removeTitle, sub: () => r.removeSub, done: r.removed },
    again: { button: r.again, title: r.againTitle, sub: () => r.againSub, done: r.againDone },
  };
  const tabs = (
    <ControlTabs
      label={t.title}
      value={view}
      onChange={(v) => {
        setView(v);
        setPlace(FIRST);
      }}
      options={[
        { value: 'waiting', label: c.waiting },
        { value: 'decided', label: c.decided },
      ]}
    />
  );
  const tests = kind.tests && role === 'SUPER_ADMIN' ? (
    <button
      type="button"
      className={records.tests}
      aria-pressed={test}
      onClick={() => {
        setTest(!test);
        setPlace(FIRST);
      }}
    >
      {messages.locker.admin.tests}
    </button>
  ) : null;
  const dialog = asking ? (
    <ReasonDialog
      title={fill(words[asking.what].title, { name: asking.row.fullName })}
      sub={words[asking.what].sub(asking.row)}
      button={words[asking.what].button}
      noReason={isYes(asking.what)}
      danger={!isYes(asking.what)}
      send={(reason) => api(`/admin/${kind.path}/${asking.row.id}/${asking.what}`, { method: 'POST', body: isYes(asking.what) ? {} : { reason } })}
      onClose={() => setAsking(null)}
      onDone={() => {
        toast(words[asking.what].done);
        setAsking(null);
        setShown(null);
        void list.load();
      }}
    />
  ) : null;
  const stateOf = (r: T): State => kind.outcome(r) ?? { tone: STATE_TONE[r.status], text: a.state[r.status] };
  const cardButton = (row: T, what: Ask, main = false, off = false) => (
    <Button key={what} variant={main ? 'primary' : 'secondary'} fullWidth disabled={off} onClick={() => setAsking({ row, what })}>
      {words[what].button}
    </Button>
  );
  const buttonsOf = (r: T) => {
    const later = kind.later?.(r);
    if (kind.outcome(r) === null) return [cardButton(r, 'refuse'), cardButton(r, 'approve', true, kind.strict && r.otherAccount)];
    return later ? [cardButton(r, later, later === 'again')] : [];
  };
  const card = shown ? (
    <InfoCard
      mark={initials(shown.fullName)}
      name={shown.fullName}
      under={<StateLine {...stateOf(shown)} />}
      who={shown}
      alerts={shown.otherAccount ? [t.errTaken] : []}
      facts={
        <>
          {kind.numbers(seen(shown)).map(([label, value]) => (
            <Fact key={label} label={label}>
              {value}
            </Fact>
          ))}
          {show(shown) ? <Fact label="">{show(shown)}</Fact> : null}
          <Fact label={messages.tables.asked}>{whenText(a, shown.askedAt)}</Fact>
          {shown.decidedAt ? (
            <>
              <Fact label={messages.tables.decidedBy}>{shown.decidedBy ?? '—'}</Fact>
              <Fact label={c.decided}>{whenText(a, shown.decidedAt)}</Fact>
            </>
          ) : null}
          {shown.reason ? <Fact label={a.reason}>{shown.reason}</Fact> : null}
        </>
      }
      buttons={buttonsOf(shown)}
      onClose={() => setShown(null)}
    />
  ) : null;
  if (wide) {
    const c2 = messages.tables;
    const decided = view === 'decided';
    return (
      <div className={`${members.page} ${control.page}`}>
        <ControlCard head={tabs} right={tests}>
          <ControlTable
            list={list}
            empty={{ icon: decided ? CLOCK : TICK, good: !decided, title: decided ? c.noneDecided : c.none, sub: t.noneSub }}
            columns={kind.columns({
              member: (width, sub) => ({
                label: a.member,
                width,
                cell: (r) => <NameCell mark={initials(r.fullName)} name={r.fullName} sub={sub ? messages.panel.role[r.role] : undefined} />,
              }),
              role: (width) => ({ label: a.role, width, cell: (r) => <span className={members.role}>{messages.panel.role[r.role]}</span> }),
              city: (width) => ({ label: a.city, width, cell: (r) => <CityCell city={r.city} /> }),
              number: (label, width, text) => ({
                label,
                width,
                cell: (r) => (
                  <>
                    {text(r)}
                    {r.otherAccount ? <p className={control.taken}>{t.errTaken}</p> : null}
                  </>
                ),
              }),
              phone: (label, width, text) => ({
                label,
                width,
                cell: (r) => (
                  <>
                    {text(seen(r))}
                    {show(r)}
                    {r.otherAccount && kind.strict ? <p className={control.taken}>{t.errTaken}</p> : null}
                  </>
                ),
              }),
              asked: (width) => ({ label: c2.asked, width, cell: (r) => <span className={control.date}>{whenText(a, r.askedAt)}</span> }),
              // Waiting: nobody decided yet, so this column is not there.
              decided: (width) =>
                decided
                  ? [
                      {
                        label: c2.decidedBy,
                        width,
                        cell: (r) => (
                          <>
                            <p className={control.by}>{r.decidedBy ?? '—'}</p>
                            {r.decidedAt ? <p className={control.small}>{whenText(a, r.decidedAt)}</p> : null}
                            {r.reason ? <p className={control.small}>{fill(messages.activity.reason, { r: r.reason })}</p> : null}
                          </>
                        ),
                      },
                    ]
                  : [],
              status: (width) => ({
                label: a.status,
                width,
                cell: (r) => {
                  const outcome = kind.outcome(r);
                  const tone = outcome?.tone ?? STATE_TONE[r.status];
                  return (
                    <Badge tone={tone === 'verified' ? 'ok' : tone} className={members.dotted}>
                      {outcome?.text ?? a.state[r.status]}
                    </Badge>
                  );
                },
              }),
            })}
            action={{
              label: a.action,
              width: decided ? 172 : 184,
              cell: (r) => {
                const later = kind.later?.(r);
                const row = (what: Ask, off = false) => <RowButton text={words[what].button} name={r.fullName} disabled={off} onClick={() => setAsking({ row: r, what })} />;
                return kind.outcome(r) === null ? (
                  <>
                    {row('refuse')}
                    {row('approve', kind.strict && r.otherAccount)}
                  </>
                ) : later ? (
                  row(later)
                ) : null;
              },
            }}
          />
        </ControlCard>
        {dialog ?? card}
      </div>
    );
  }
  return (
    <div className={lines.page}>
      {tabs}
      {tests}
      {onlyLate ? (
        <LateChip
          onClear={() => {
            setLateOnly(false);
            setPlace(FIRST);
          }}
        />
      ) : null}
      <ControlLines
        list={list}
        empty={{ icon: view === 'decided' ? CLOCK : TICK, good: view === 'waiting', title: view === 'decided' ? c.noneDecided : c.none, sub: t.noneSub }}
        onOpen={setShown}
        line={(r) => ({
          mark: initials(r.fullName),
          name: r.fullName,
          badge: stateOf(r),
          sub: <RoleAndCity role={r.role} city={r.city} />,
          third: <div className={lines.third}>{kind.short(r)}</div>,
          alert: r.otherAccount ? t.errTaken : undefined,
        })}
      />
      {dialog ?? card}
    </div>
  );
}

const oldAndNew = (r: PhoneChangeRow) => (
  <span className={control.change}>
    <span className={control.date}>{r.oldPhone}</span>
    <span className={control.change}>
      <Icon path={ARROW_RIGHT} size={14} />
      <b>{r.newPhone}</b>
    </span>
  </span>
);
/** Another phone number for a member (owner, 18 Dec 2026; Phase 2.5). */
export function PhoneChangesScreen(start: Start) {
  const { phones: t, tables: c } = usePreferences().messages;
  return (
    <RequestsScreen<PhoneChangeRow>
      {...start}
      kind={{
        path: 'phone-changes',
        t,
        strict: true,
        full: (r, got) => ({ ...r, ...got }),
        numbers: (r) => [
          [t.now, r.oldPhone],
          [t.next, r.newPhone],
        ],
        short: oldAndNew,
        outcome: (r) => (r.approved === null ? null : r.approved ? { tone: 'ok', text: t.approved } : { tone: 'bad', text: t.refused }),
        approveSub: (r) => fill(t.approveSub, { p: r.newPhone }),
        columns: (part) => [
          part.member(),
          part.role(112),
          part.city(136),
          part.phone(c.numbers, 264, oldAndNew),
          part.asked(128),
          ...part.decided(144),
          part.status(124),
        ],
      }}
    />
  );
}

const RERA_TONE: Record<NonNullable<ReraRow['outcome']>, BadgeTone> = { VERIFIED: 'verified', REFUSED: 'bad', REPLACED: 'info', REMOVED: 'bad' };
/** RERA numbers of builders and developers: checked by hand on the RERA site, then the badge (P1 Members; Phase 2.6). */
export function ReraScreen(start: Start) {
  const t = usePreferences().messages.rera;
  return (
    <RequestsScreen<ReraRow>
      {...start}
      kind={{
        path: 'rera',
        t,
        numbers: (r) => [[t.number, <ReraNumber key="n" value={r.number} />]],
        short: (r) => (
          <span className={lines.number}>
            <ReraNumber value={r.number} />
          </span>
        ),
        outcome: (r) => (r.outcome ? { tone: RERA_TONE[r.outcome], text: t.outcome[r.outcome] } : null),
        approveSub: () => t.approveSub,
        columns: (part) => [
          part.member(undefined, true),
          part.city(124),
          part.number(t.number, 204, (r) => (
            <b className={control.rera}>
              <ReraNumber value={r.number} />
            </b>
          )),
          part.asked(116),
          ...part.decided(208),
          part.status(120),
        ],
        later: (r) => (r.outcome === 'VERIFIED' ? 'remove' : r.canGiveAgain ? 'again' : null),
      }}
    />
  );
}

/** Shops of vendors that ask for the "Verified" badge (P6; Phase 8.4): Super Admin calls or goes there, then the badge. */
export function ShopBadgesScreen(start: Start) {
  const { messages, locale } = usePreferences();
  const { rera, shopBadge } = messages;
  const t = { ...rera, ...shopBadge, outcome: { ...rera.outcome, REPLACED: shopBadge.replaced } };
  const does = (r: ReraRow) => r.shop?.categories.map((c) => nameIn(c, locale)).join(', ') ?? '';
  const see = (r: ReraRow) =>
    r.shop ? (
      <Link href={`/vendors/${r.shop.id}`} prefetch={false} className={control.link}>
        {t.see}
      </Link>
    ) : null;
  return (
    <RequestsScreen<ReraRow>
      {...start}
      kind={{
        path: 'shops',
        t,
        tests: true,
        full: (r, { phone }) => (r.shop && phone ? { ...r, shop: { ...r.shop, phone } } : r),
        numbers: (r) => [
          [t.shop, r.number],
          [t.does, does(r) || '—'],
          [t.phone, r.shop?.phone ?? '—'],
          ['', see(r)],
        ],
        short: (r) => <span className={lines.number}>{r.number}</span>,
        outcome: (r) => (r.outcome ? { tone: RERA_TONE[r.outcome], text: t.outcome[r.outcome] } : null),
        approveSub: () => t.approveSub,
        columns: (part) => [
          part.member(190, true),
          part.number(t.shop, 300, (r) => (
            <>
              <b className={control.rera}>{r.number}</b>
              <p className={control.small}>{does(r)}</p>
              {see(r)}
            </>
          )),
          part.phone(t.phone, 140, (r) => <span className={control.date}>{r.shop?.phone ?? '—'}</span>),
          part.asked(116),
          ...part.decided(180),
          part.status(120),
        ],
        later: (r) => (r.outcome === 'VERIFIED' ? 'remove' : r.canGiveAgain ? 'again' : null),
      }}
    />
  );
}
