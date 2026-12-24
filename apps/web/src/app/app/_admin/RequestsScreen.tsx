'use client';

import { type ReactNode, useState } from 'react';
import { Badge, type BadgeTone } from '../../../components/Chip';
import { EmptyState } from '../../../components/EmptyState';
import { ListFooter } from '../../../components/ListFooter';
import { LoadFailed } from '../../../components/LoadFailed';
import { OptionGroup } from '../../../components/OptionGroup';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import type { Messages } from '../../../i18n/messages';
import { api } from '../../../lib/api';
import admin from './Admin.module.css';
import { BackToSettings } from './BackToSettings';
import styles from './Control.module.css';
import type { MemberRequest, PhoneChangeRow, ReraRow } from './control-types';
import demo from './Demo.module.css';
import { STATE_TONE, whenText } from './member-types';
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
}

/** Requests of members that Super Admin, or staff with the right, answers with yes or no: a card each, Waiting and Decided. */
function RequestsScreen<T extends MemberRequest>({ kind }: { kind: Kind<T> }) {
  const { messages } = usePreferences();
  const { t } = kind;
  const c = messages.phones;
  const a = messages.admin;
  const toast = useToast();
  const [view, setView] = useState<'waiting' | 'decided'>('waiting');
  const [place, setPlace] = useState<Place>(FIRST);
  const [asking, setAsking] = useState<{ row: T; what: Ask } | null>(null);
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
  return (
    <div className={demo.page}>
      <BackToSettings />
      <div className={demo.tabs}>
        <OptionGroup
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
      {asking ? (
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
      ) : null}
    </div>
  );
}

/** Another phone number for a member (owner, 18 Dec 2026; Phase 2.5). */
export function PhoneChangesScreen() {
  const t = usePreferences().messages.phones;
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
        later: (r) => (r.outcome === 'VERIFIED' ? 'remove' : r.canGiveAgain ? 'again' : null),
      }}
    />
  );
}
