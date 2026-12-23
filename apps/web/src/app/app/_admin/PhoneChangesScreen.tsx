'use client';

import { useState } from 'react';
import { Badge } from '../../../components/Chip';
import { EmptyState } from '../../../components/EmptyState';
import { ListFooter } from '../../../components/ListFooter';
import { LoadFailed } from '../../../components/LoadFailed';
import { OptionGroup } from '../../../components/OptionGroup';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import admin from './Admin.module.css';
import { BackToSettings } from './BackToSettings';
import styles from './Control.module.css';
import type { PhoneChangeRow } from './control-types';
import demo from './Demo.module.css';
import { STATE_TONE, whenText } from './member-types';
import { ReasonDialog } from './ReasonDialog';
import { FIRST, type Place, useList } from './useList';

/** Members who asked for another phone number (owner, 18 Dec 2026; Phase 2.5): Super Admin, or staff with the right, says yes or no. */
export function PhoneChangesScreen() {
  const { messages } = usePreferences();
  const t = messages.phones;
  const a = messages.admin;
  const toast = useToast();
  const [view, setView] = useState<'waiting' | 'decided'>('waiting');
  const [place, setPlace] = useState<Place>(FIRST);
  const [asking, setAsking] = useState<{ row: PhoneChangeRow; yes: boolean } | null>(null);
  const list = useList<PhoneChangeRow>(`/admin/phone-changes?view=${view}`, place, setPlace);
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
            { value: 'waiting', label: t.waiting },
            { value: 'decided', label: t.decided },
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
        <EmptyState title={view === 'waiting' ? t.none : t.noneDecided} sub={t.noneSub} />
      ) : (
        <>
          <ul className={demo.invites}>
            {list.items.map((r) => (
              <li key={r.id} className={demo.invite}>
                <div className={demo.inviteHead}>
                  <p className={styles.personName}>{r.fullName}</p>
                  {r.approved === null ? <Badge tone={STATE_TONE[r.status]}>{a.state[r.status]}</Badge> : <Badge tone={r.approved ? 'ok' : 'bad'}>{r.approved ? t.approved : t.refused}</Badge>}
                </div>
                <p className={demo.inviteSub}>{[messages.panel.role[r.role], r.city].filter(Boolean).join(' · ')}</p>
                <dl className={styles.numbers}>
                  <div>
                    <dt>{t.now}</dt>
                    <dd>{r.oldPhone}</dd>
                  </div>
                  <div>
                    <dt>{t.next}</dt>
                    <dd>{r.newPhone}</dd>
                  </div>
                </dl>
                {r.otherAccount ? <p className={demo.tooShort}>{t.errTaken}</p> : null}
                <p className={demo.inviteSub}>
                  {fill(t.asked, { t: whenText(a, r.askedAt) })}
                  {r.decidedAt ? (
                    <>
                      <br />
                      {fill(t.by, { name: r.decidedBy ?? '', t: whenText(a, r.decidedAt) })}
                    </>
                  ) : null}
                  {r.reason ? (
                    <>
                      <br />
                      {fill(messages.activity.reason, { r: r.reason })}
                    </>
                  ) : null}
                </p>
                {r.approved === null ? (
                  <div className={styles.decide}>
                    <button type="button" className={admin.small} aria-label={`${t.refuse}: ${r.fullName}`} onClick={() => setAsking({ row: r, yes: false })}>
                      {t.refuse}
                    </button>
                    <button type="button" className={admin.small} disabled={r.otherAccount} aria-label={`${t.approve}: ${r.fullName}`} onClick={() => setAsking({ row: r, yes: true })}>
                      {t.approve}
                    </button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
          <ListFooter {...list.pager} />
        </>
      )}
      {asking ? (
        <ReasonDialog
          title={asking.yes ? fill(t.approveTitle, { name: asking.row.fullName }) : fill(t.refuseTitle, { name: asking.row.fullName })}
          sub={asking.yes ? fill(t.approveSub, { p: asking.row.newPhone }) : t.refuseSub}
          button={asking.yes ? t.approve : t.refuse}
          noReason={asking.yes}
          danger={!asking.yes}
          send={(reason) => api(`/admin/phone-changes/${asking.row.id}/${asking.yes ? 'approve' : 'refuse'}`, { method: 'POST', body: asking.yes ? {} : { reason } })}
          onClose={() => setAsking(null)}
          onDone={() => {
            toast(asking.yes ? t.approved : t.refused);
            setAsking(null);
            void list.load();
          }}
        />
      ) : null}
    </div>
  );
}
