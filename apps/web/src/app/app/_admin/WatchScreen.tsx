'use client';

import { useCallback, useState } from 'react';
import { usePreferences } from '../../../components/PreferencesProvider';
import { api } from '../../../lib/api';
import lines from './ControlLines.module.css';
import { ControlTabs, useControlTable } from './ControlTable';
import { useRefresh } from './useRefresh';
import { WatchAlerts } from './WatchAlerts';
import { WatchBlocked } from './WatchBlocked';
import { WatchLimits } from './WatchLimits';
import { WatchUse } from './WatchUse';
import type { WatchView } from './watch-types';

export type WatchTab = 'alerts' | 'limits' | 'blocked' | 'use';

/** Aangan control > "Watch and limits" (P1 Security, V5-24 "Nigrani"; Phase 10.4): what was unusual, how much is allowed, who is kept out, who uses what. `open`: the alert of a tap on the phone's message. */
export function WatchScreen({ start, open }: { start: WatchTab; open?: string }) {
  const { messages } = usePreferences();
  const t = messages.watch;
  const wide = useControlTable();
  const [tab, setTab] = useState<WatchTab>(start);
  const [view, setView] = useState<WatchView | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    const res = await api<WatchView>('/admin/watch');
    setFailed(!res.ok);
    if (res.ok) setView(res.data);
  }, []);
  useRefresh(load);
  const tabs = (
    <ControlTabs
      label={t.title}
      value={tab}
      onChange={setTab}
      options={(['alerts', 'limits', 'blocked', 'use'] as const).map((value) => ({ value, label: value === 'alerts' && view?.waiting ? `${t.tabs.alerts} (${view.waiting})` : t.tabs[value] }))}
    />
  );
  const own = view?.own ?? null;
  const inCard = wide ? tabs : null;
  const body =
    tab === 'alerts' ? (
      <WatchAlerts tabs={inCard} waiting={view?.waiting ?? 0} own={own} open={open} onChanged={load} />
    ) : tab === 'limits' ? (
      <WatchLimits tabs={inCard} view={view} failed={failed} load={load} />
    ) : tab === 'blocked' ? (
      <WatchBlocked tabs={inCard} own={own} />
    ) : (
      <WatchUse tabs={inCard} />
    );
  if (wide) return body;
  return (
    <div className={lines.page}>
      {tabs}
      {body}
    </div>
  );
}
