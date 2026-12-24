'use client';

import { type ReactNode, useState } from 'react';
import { Badge, type BadgeTone } from '../../../components/Chip';
import { EmptyState } from '../../../components/EmptyState';
import { Icon } from '../../../components/icons';
import { ListFooter } from '../../../components/ListFooter';
import { LoadFailed } from '../../../components/LoadFailed';
import { OptionGroup } from '../../../components/OptionGroup';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import type { Messages } from '../../../i18n/messages';
import { api } from '../../../lib/api';
import { initials } from '../../../lib/panel-nav';
import admin from './Admin.module.css';
import { BackToSettings } from './BackToSettings';
import styles from './Control.module.css';
import { CityCell, type Column, ControlCard, ControlTable, NameCell, RowButton, TICK, useControlTable } from './ControlTable';
import control from './ControlTable.module.css';
import type { MemberRequest, PhoneChangeRow, ReraRow } from './control-types';
import demo from './Demo.module.css';
import { STATE_TONE, whenText } from './member-types';
import members from './Members.module.css';
import { ARROW as ARROW_RIGHT, CLOCK } from './MembersTop';
import { ReraNumber } from '../ReraNumber';
import { ReasonDialog } from './ReasonDialog';
import { FIRST, type Place, useList } from './useList';

type Ask = 'approve' | 'refuse' | 'remove' | 'again';
/** Yes: no reason is asked. */
const isYes = (what: Ask) => what === 'approve' || what === 'again';
interface Outcome {
  tone: BadgeTone;
  text: string;
}
/** The words and lines that differ between a phone number and a RERA number. */
interface Kind<T> {
  /** /admin/<path>, /admin/<path>/<id>/approve ... */
  path: string;
  t: Messages['phones'] | Messages['rera'];
  /** The numbers on the card: label and value. */
  numbers: (row: T) => [string, ReactNode][];
  /** Long numbers: under their label, not beside it. */
  under?: boolean;
  /** Another account has the number: approve stays off (else only the red line). */
  strict?: boolean;
  outcome: (row: T) => Outcome | null;
  approveSub: (row: T) => string;
  /** What can still be done with a decided request. */
  later?: (row: T) => 'remove' | 'again' | null;
  /** The columns on a computer, made of the parts both kinds share. */
  columns: (part: Parts<T>) => Column<T>[];
}
interface Parts<T> {
  /** `sub`: the role stands under the name. */
  member: (width?: number, sub?: boolean) => Column<T>;
  role: (width: number) => Column<T>;
  city: (width: number) => Column<T>;
  number: (label: string, width: number, text: (row: T) => ReactNode) => Column<T>;
  asked: (width: number) => Column<T>;
  decided: (width: number) => Column<T>[];
  status: (width: number) => Column<T>;
}

/** Requests of members that Super Admin, or staff with the right, answers with yes or no, Waiting and Decided: a card each, a line on a computer. */
function RequestsScreen<T extends MemberRequest>({ kind }: { kind: Kind<T> }) {
  const { messages } = usePreferences();
  const { t } = kind;
  const c = messages.phones;
  const a = messages.admin;
  const toast = useToast();
  const [view, setView] = useState<'waiting' | 'decided'>('waiting');
  const [place, setPlace] = useState<Place>(FIRST);
  const [asking, setAsking] = useState<{ row: T; what: Ask } | null>(null);
  const wide = useControlTable();
  const list = useList<T>(`/admin/${kind.path}?view=${view}`, place, setPlace);
  const button = (row: T, what: Ask, text: string, off = false) => (
    <button type="button" className={admin.small} disabled={off} aria-label={`${text}: ${row.fullName}`} onClick={() => setAsking({ row, what })}>
      {text}
    </button>
  );
  const words: Record<Ask, { button: string; title: string; sub: (row: T) => string; done: string }> = {
    approve: { button: c.approve, title: t.approveTitle, sub: kind.approveSub, done: c.approved },
    refuse: { button: c.refuse, title: t.refuseTitle, sub: () => c.refuseSub, done: c.refused },
    remove: { button: messages.rera.remove, title: messages.rera.removeTitle, sub: () => messages.rera.removeSub, done: messages.rera.removed },
    again: { button: messages.rera.again, title: messages.rera.againTitle, sub: () => messages.rera.againSub, done: messages.rera.againDone },
  };
  const tabs = (
    <OptionGroup
      compact={wide}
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
        void list.load();
      }}
    />
  ) : null;
  if (wide) {
    const c2 = messages.tables;
    const decided = view === 'decided';
    return (
      <div className={`${members.page} ${control.page}`}>
        <BackToSettings />
        <ControlCard head={tabs}>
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
        {dialog}
      </div>
    );
  }
  return (
    <div className={demo.page}>
      <BackToSettings />
      <div className={demo.tabs}>
        {tabs}
      </div>
      {!list.items ? (
        list.failed ? (
          <LoadFailed onRetry={() => void list.load()} />
        ) : (
          <SkeletonList rows={2} label={messages.common.loading} />
        )
      ) : list.items.length === 0 ? (
        <EmptyState title={view === 'waiting' ? c.none : c.noneDecided} sub={t.noneSub} />
      ) : (
        <>
          <ul className={demo.invites}>
            {list.items.map((r) => {
              const outcome = kind.outcome(r);
              const later = kind.later?.(r);
              return (
                <li key={r.id} className={demo.invite}>
                  <div className={demo.inviteHead}>
                    <p className={styles.personName}>{r.fullName}</p>
                    <Badge tone={outcome?.tone ?? STATE_TONE[r.status]}>{outcome?.text ?? a.state[r.status]}</Badge>
                  </div>
                  <p className={demo.inviteSub}>{[messages.panel.role[r.role], r.city].filter(Boolean).join(' · ')}</p>
                  <dl className={kind.under ? `${styles.numbers} ${styles.under}` : styles.numbers}>
                    {kind.numbers(r).map(([label, value]) => (
                      <div key={label}>
                        <dt>{label}</dt>
                        <dd>{value}</dd>
                      </div>
                    ))}
                  </dl>
                  {r.otherAccount ? <p className={demo.tooShort}>{t.errTaken}</p> : null}
                  <p className={demo.inviteSub}>
                    {fill(c.asked, { t: whenText(a, r.askedAt) })}
                    {r.decidedAt ? (
                      <>
                        <br />
                        {fill(c.by, { name: r.decidedBy ?? '', t: whenText(a, r.decidedAt) })}
                      </>
                    ) : null}
                    {r.reason ? (
                      <>
                        <br />
                        {fill(messages.activity.reason, { r: r.reason })}
                      </>
                    ) : null}
                  </p>
                  {outcome === null ? (
                    <div className={styles.decide}>
                      {button(r, 'refuse', c.refuse)}
                      {button(r, 'approve', c.approve, kind.strict && r.otherAccount)}
                    </div>
                  ) : later ? (
                    <div className={demo.inviteButtons}>{button(r, later, words[later].button)}</div>
                  ) : null}
                </li>
              );
            })}
          </ul>
          <ListFooter {...list.pager} />
        </>
      )}
      {dialog}
    </div>
  );
}

/** Another phone number for a member (owner, 18 Dec 2026; Phase 2.5). */
export function PhoneChangesScreen() {
  const { phones: t, tables: c } = usePreferences().messages;
  return (
    <RequestsScreen<PhoneChangeRow>
      kind={{
        path: 'phone-changes',
        t,
        strict: true,
        numbers: (r) => [
          [t.now, r.oldPhone],
          [t.next, r.newPhone],
        ],
        outcome: (r) => (r.approved === null ? null : r.approved ? { tone: 'ok', text: t.approved } : { tone: 'bad', text: t.refused }),
        approveSub: (r) => fill(t.approveSub, { p: r.newPhone }),
        columns: (part) => [
          part.member(),
          part.role(112),
          part.city(136),
          part.number(c.numbers, 264, (r) => (
            <span className={control.change}>
              <span className={control.date}>{r.oldPhone}</span>
              <Icon path={ARROW_RIGHT} size={14} />
              <b>{r.newPhone}</b>
            </span>
          )),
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
export function ReraScreen() {
  const t = usePreferences().messages.rera;
  return (
    <RequestsScreen<ReraRow>
      kind={{
        path: 'rera',
        t,
        numbers: (r) => [[t.number, <ReraNumber key="n" value={r.number} />]],
        under: true,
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
