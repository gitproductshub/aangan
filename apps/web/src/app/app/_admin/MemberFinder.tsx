'use client';

import { useEffect, useState } from 'react';
import { Badge } from '../../../components/Chip';
import { usePreferences } from '../../../components/PreferencesProvider';
import { api } from '../../../lib/api';
import dialog from '../Settings.module.css';
import styles from './Admin.module.css';
import { DialogFrame } from './DialogFrame';
import { MemberSearch, SearchHelp } from './ListTools';
import { type MemberListRow, type MemberRole, type StateFilter, stateLabel, STATE_TONE } from './member-types';

/** Find one member by name, email or full phone number, and tap on the right one. */
export function MemberFinder({ title, sub, role, status, not, onPick, onClose }: { title: string; sub: string; role?: MemberRole; status?: StateFilter; not: string; onPick: (member: MemberListRow) => void; onClose: () => void }) {
  const { messages, locale } = usePreferences();
  const t = messages.admin;
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [found, setFound] = useState<{ q: string; items: MemberListRow[] } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!q) return;
    let active = true;
    void api<{ items: MemberListRow[] }>(`/admin/members?${new URLSearchParams({ ...(role ? { role } : {}), ...(status ? { status } : {}), q, limit: '10' })}`).then((res) => {
      if (!active) return;
      setFailed(!res.ok);
      if (res.ok) setFound({ q, items: res.data.items.filter((m) => m.id !== not && m.status !== 'CLOSED') });
    });
    return () => {
      active = false;
    };
  }, [q, not, role, status]);

  const items = q && found?.q === q ? found.items : null;
  return (
    <DialogFrame title={title} busy={false} error={failed ? t.failed : null} onClose={onClose}>
      <p className={dialog.how}>{sub}</p>
      <MemberSearch text={text} q={q} placeholder={t.searchPh} className={styles.find} onText={setText} onSearch={setQ} />
      <SearchHelp text={text} />
      {items ? (
        items.length === 0 ? (
          <p className={dialog.how}>{t.noneTitle}</p>
        ) : (
          <ul className={`${styles.history} ${styles.results}`}>
            {items.map((m) => (
              <li key={m.id}>
                <button type="button" className={`${dialog.device} ${styles.result}`} onClick={() => onPick(m)}>
                  <span className={dialog.deviceText}>
                    <span className={`${dialog.deviceName} ${styles.resultLine}`}>{m.fullName}</span>
                    <span className={`${dialog.deviceSub} ${styles.resultLine}`}>{[m.email, m.city].filter(Boolean).join(' · ')}</span>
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
