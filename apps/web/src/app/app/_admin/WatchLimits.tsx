'use client';

import Link from 'next/link';
import { type ReactNode, useState } from 'react';
import { Icon } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { TextField } from '../../../components/TextField';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { CLOCK } from '../../../lib/page-icons';
import settings from '../Settings.module.css';
import { ControlLines } from './ControlLines';
import lines from './ControlLines.module.css';
import { ControlCard, ControlTable, NameCell, RowButton, useControlTable } from './ControlTable';
import control from './ControlTable.module.css';
import look from './Listings.module.css';
import login from './LoginSettings.module.css';
import { ALERT } from './MemberRows';
import members from './Members.module.css';
import { ReasonDialog } from './ReasonDialog';
import { ResetToDefault } from './ResetToDefault';
import { countText, LIMIT_NAMES, type LimitName, type WatchView } from './watch-types';

type Row = { id: LimitName | 'perDay' };
const LISTINGS = '/app/settings/listings';

/** How much is allowed (P1 Security "rate limit: login, listing, inquiry, search") and when Super Admin gets an alert. Properties and enquiries a day stand with the other settings of the listings. */
export function WatchLimits({ tabs, view, failed, load }: { tabs: ReactNode; view: WatchView | null; failed: boolean; load: () => Promise<void> }) {
  const { messages, locale } = usePreferences();
  const t = messages.watch;
  const wide = useControlTable();
  const toast = useToast();
  const [open, setOpen] = useState<LimitName | null>(null);
  const list = { items: view ? ([...LIMIT_NAMES.slice(0, 6), 'perDay', ...LIMIT_NAMES.slice(6)] as Row['id'][]).map((id): Row => ({ id })) : null, failed, load };
  const empty = { icon: CLOCK, title: t.title };
  const name = (id: Row['id']) => (id === 'perDay' ? t.perDay : t.names[id]);
  const about = (id: Row['id']) => (id === 'perDay' ? t.perDaySub : t.limitAbout[id]);
  const value = (id: Row['id'], from: 'now' | 'defaults') => {
    if (!view) return '';
    if (id !== 'perDay') return countText(view.limits[from][id], locale);
    return from === 'now' ? fill(t.perDayNow, { a: view.perDay.listings, b: view.perDay.enquiries }) : '';
  };
  const mark = (id: Row['id']) => <Icon path={id === 'tries' || id === 'megabytes' ? ALERT : CLOCK} size={20} strokeWidth={1.9} />;
  const s = messages.loginSet;
  return (
    <div className={login.page}>
      {wide ? (
        <ControlCard head={tabs}>
          <ControlTable
            list={list}
            empty={empty}
            columns={[
              { label: s.setting, cell: ({ id }) => <NameCell square mark={mark(id)} name={name(id)} sub={about(id)} /> },
              { label: s.now, width: 150, cell: ({ id }) => <b>{value(id, 'now')}</b> },
              { label: s.standard, width: 150, cell: ({ id }) => <span className={control.other}>{value(id, 'defaults')}</span> },
            ]}
            action={{
              label: messages.admin.action,
              width: 130,
              cell: ({ id }) =>
                id === 'perDay' ? (
                  <Link href={LISTINGS} prefetch={false} className={`${members.open} ${look.openLink}`} aria-label={`${s.change}: ${t.perDay}`}>
                    {s.change}
                  </Link>
                ) : (
                  <RowButton text={s.change} name={t.names[id]} onClick={() => setOpen(id)} />
                ),
            }}
          />
        </ControlCard>
      ) : (
        <ControlLines
          list={list}
          empty={empty}
          onOpen={({ id }) => id !== 'perDay' && setOpen(id)}
          line={({ id }) => ({ mark: mark(id), name: name(id), href: id === 'perDay' ? LISTINGS : undefined, sub: <p className={lines.small}>{value(id, 'now')}</p> })}
        />
      )}
      {view ? (
        <section className={`${settings.card} ${login.reset}`} aria-label={messages.reset.title}>
          <ResetToDefault
            reason
            sub={t.resetSub}
            lines={LIMIT_NAMES.filter((id) => view.limits.now[id] !== view.limits.defaults[id]).map((id) => ({ label: t.names[id], now: value(id, 'now'), standard: value(id, 'defaults') }))}
            send={(reason) => api('/admin/watch/limits/reset', { method: 'POST', body: { reason } })}
            onDone={() => void load()}
          />
        </section>
      ) : null}
      {view && open ? (
        <LimitDialog
          key={open}
          what={open}
          view={view}
          onClose={() => setOpen(null)}
          onDone={() => {
            setOpen(null);
            toast(messages.settings.saved);
            void load();
          }}
        />
      ) : null}
    </div>
  );
}

function LimitDialog({ what, view, onClose, onDone }: { what: LimitName; view: WatchView; onClose: () => void; onDone: () => void }) {
  const { messages, locale } = usePreferences();
  const t = messages.watch;
  const now = view.limits.now[what];
  const [text, setText] = useState(String(now));
  const n = Number(text);
  const range = fill(t.limitRange, { a: countText(view.limits.least[what], locale), b: countText(view.limits.most, locale) });
  const right = n >= view.limits.least[what] && n <= view.limits.most;
  return (
    <ReasonDialog title={t.names[what]} sub={t.limitAbout[what]} button={messages.staff.save} blocked={!right || n === now} send={(reason) => api('/admin/watch/limits', { method: 'POST', body: { what, value: n, reason } })} onClose={onClose} onDone={onDone}>
      <TextField label={t.limitNew} value={text} inputMode="numeric" autoComplete="off" onChange={(e) => setText(e.target.value.replace(/\D/g, '').slice(0, 6))} error={text !== '' && !right ? range : undefined} />
      <p className={login.hint}>{range}</p>
    </ReasonDialog>
  );
}
