'use client';

import Link from 'next/link';
import { useCallback, useState } from 'react';
import { Badge } from '../../../components/Chip';
import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { dateText, timeText } from '../../../lib/date';
import { CLOCK, FACE, LOCK, PHONE, SEARCH } from '../../../lib/page-icons';
import settings from '../Settings.module.css';
import { EMERGENCIES, type EmergencyName } from './control-types';
import { ControlLines } from './ControlLines';
import lines from './ControlLines.module.css';
import { ControlCard, ControlTable, NameCell, RowButton, useControlTable } from './ControlTable';
import look from './Listings.module.css';
import login from './LoginSettings.module.css';
import members from './Members.module.css';
import { ReasonDialog } from './ReasonDialog';
import { ResetToDefault } from './ResetToDefault';
import { useRefresh } from './useRefresh';

const PHONE_LOGIN = '/app/settings/login';
const HOUSE = 'M3 11l9-8l9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z';
type Row = { id: EmergencyName | 'phone' };
const ROWS: Row[] = [...EMERGENCIES, 'phone' as const].map((id) => ({ id }));
const ICONS: Record<Row['id'], string> = { maintenance: LOCK, readOnly: SEARCH, signup: FACE, listing: HOUSE, google: ICON.globe, oldApps: CLOCK, phone: PHONE };

/**
 * Aangan control > "Emergency switches" (P1 Master Control; Phase 10.6): each one a line that says whether it runs and since when.
 * A tap asks why and for the authenticator code. The SMS login has its own place in "Login and OTP"; its line leads there.
 */
export function EmergencyScreen() {
  const { messages } = usePreferences();
  const t = messages.emergency;
  const wide = useControlTable();
  const toast = useToast();
  const [stopped, setStopped] = useState<Partial<Record<EmergencyName, string>> | null>(null);
  const [failed, setFailed] = useState(false);
  const [asking, setAsking] = useState<EmergencyName | null>(null);
  const load = useCallback(async () => {
    const res = await api<{ stopped: Partial<Record<EmergencyName, string>> }>('/admin/emergency');
    setFailed(!res.ok);
    if (res.ok) setStopped(res.data.stopped);
  }, []);
  useRefresh(load);
  const list = { items: stopped ? ROWS : null, failed, load };
  const empty = { icon: LOCK, title: t.title };
  const since = (id: Row['id']) => (id === 'phone' ? undefined : stopped?.[id]);
  const name = (id: Row['id']) => (id === 'phone' ? t.phone : t.names[id]);
  const about = (id: Row['id']) => (id === 'phone' ? t.phoneSub : t.about[id]);
  const sinceText = (iso: string) => fill(t.since, { d: dateText(iso), t: timeText(iso) });
  const mark = (id: Row['id']) => <Icon path={ICONS[id]} size={20} strokeWidth={1.9} />;
  const runs = asking ? stopped?.[asking] : undefined;
  return (
    <div className={login.page}>
      {wide ? (
        <ControlCard head={null}>
          <ControlTable
            list={list}
            empty={empty}
            columns={[
              { label: t.what, cell: ({ id }) => <NameCell square mark={mark(id)} name={name(id)} sub={about(id)} /> },
              {
                label: t.now,
                width: 300,
                cell: ({ id }) => {
                  const at = since(id);
                  if (id === 'phone') return '—';
                  return at ? (
                    <>
                      <Badge tone="bad">{t.running}</Badge>
                      <p className={lines.small}>{sinceText(at)}</p>
                    </>
                  ) : (
                    <Badge tone="off">{t.off}</Badge>
                  );
                },
              },
            ]}
            action={{
              label: messages.admin.action,
              width: 150,
              cell: ({ id }) =>
                id === 'phone' ? (
                  <Link href={PHONE_LOGIN} prefetch={false} className={`${members.open} ${look.openLink}`} aria-label={`${t.open}: ${t.phone}`}>
                    {t.open}
                  </Link>
                ) : (
                  <RowButton text={since(id) ? t.end : t.start} name={t.names[id]} onClick={() => setAsking(id)} />
                ),
            }}
          />
        </ControlCard>
      ) : (
        <ControlLines
          list={list}
          empty={empty}
          onOpen={({ id }) => setAsking(id === 'phone' ? null : id)}
          line={({ id }) => {
            const at = since(id);
            return {
              mark: mark(id),
              name: name(id),
              badge: at ? { text: t.running, tone: 'bad' } : undefined,
              sub: <p className={lines.small}>{at ? sinceText(at) : about(id)}</p>,
              href: id === 'phone' ? PHONE_LOGIN : undefined,
            };
          }}
        />
      )}
      {stopped ? (
        <section className={`${settings.card} ${login.reset}`} aria-label={messages.reset.title}>
          <ResetToDefault
            sub={t.resetSub}
            lines={EMERGENCIES.filter((id) => stopped[id]).map((id) => ({ label: t.names[id], now: t.running, standard: t.off }))}
            send={(reason) => api('/admin/emergency/reset', { method: 'POST', body: { reason } })}
            onDone={() => void load()}
          />
        </section>
      ) : null}
      {asking ? (
        <ReasonDialog
          key={asking}
          title={t.names[asking]}
          sub={runs ? t.askEnd : `${t.about[asking]} ${t.askStart}`}
          button={runs ? t.end : t.start}
          danger={!runs}
          send={(reason) => api('/admin/emergency', { method: 'POST', body: { what: asking, stop: !runs, reason } })}
          onClose={() => setAsking(null)}
          onDone={() => {
            setAsking(null);
            toast(messages.settings.saved);
            void load();
          }}
        />
      ) : null}
    </div>
  );
}
