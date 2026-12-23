'use client';

import { useEffect, useState } from 'react';
import { Badge } from '../../../components/Chip';
import { usePreferences } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import dialog from '../Settings.module.css';
import styles from './Admin.module.css';
import { DialogFrame } from './DialogFrame';
import { MemberSearch, SearchHelp } from './ListTools';
import { type MemberDetail, type MemberListRow, stateLabel, STATE_TONE } from './member-types';
import { ReasonDialog } from './ReasonDialog';

/** Two accounts of one person (P1 Members): find the other one (same role), then close it with a reason. */
export function MergeDialog({ member, onClose, onDone }: { member: MemberDetail; onClose: () => void; onDone: () => void }) {
  const { messages, locale } = usePreferences();
  const t = messages.admin;
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [found, setFound] = useState<{ q: string; items: MemberListRow[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const [other, setOther] = useState<MemberListRow | null>(null);

  useEffect(() => {
    if (!q) return;
    let active = true;
    void api<{ items: MemberListRow[] }>(`/admin/members?${new URLSearchParams({ role: member.role, q, limit: '10' })}`).then((res) => {
      if (!active) return;
      setFailed(!res.ok);
      if (res.ok) setFound({ q, items: res.data.items.filter((m) => m.id !== member.id && m.status !== 'CLOSED') });
    });
    return () => {
      active = false;
    };
  }, [q, member.id, member.role]);

  if (other) {
    return (
      <ReasonDialog
        danger
        title={t.mergeTitle}
        sub={fill(t.mergeSub, { o: `${other.fullName} (${other.emailMasked ?? '—'})`, name: `${member.fullName} (${member.email})` })}
        button={t.mergeDo}
        send={(reason) => api(`/admin/members/${member.id}/merge`, { method: 'POST', body: { otherId: other.id, reason } })}
        onClose={onClose}
        onDone={onDone}
      />
    );
  }
  const items = q && found?.q === q ? found.items : null;
  return (
    <DialogFrame title={t.mergeFind} busy={false} error={failed ? t.failed : null} onClose={onClose}>
      <p className={dialog.how}>{t.mergeFindSub}</p>
      <MemberSearch text={text} q={q} placeholder={t.searchPh} className={styles.find} onText={setText} onSearch={setQ} />
      <SearchHelp text={text} />
      {items ? (
        items.length === 0 ? (
          <p className={dialog.how}>{t.noneTitle}</p>
        ) : (
          <ul className={`${styles.history} ${styles.results}`}>
            {items.map((m) => (
              <li key={m.id}>
                <button type="button" className={`${dialog.device} ${styles.result}`} onClick={() => setOther(m)}>
                  <span className={dialog.deviceText}>
                    <span className={`${dialog.deviceName} ${styles.resultLine}`}>{m.fullName}</span>
                    <span className={`${dialog.deviceSub} ${styles.resultLine}`}>{[m.emailMasked, m.city].filter(Boolean).join(' · ')}</span>
                  </span>
                  <Badge tone={STATE_TONE[m.status]}>{stateLabel(t, m, locale)}</Badge>
                </button>
              </li>
            ))}
          </ul>
        )
      ) : null}
    </DialogFrame>
  );
}
