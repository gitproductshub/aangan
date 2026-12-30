'use client';

import { type ReactNode, useCallback, useState } from 'react';
import { Button } from '../../../components/Button';
import { Icon } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { dateText, timeText } from '../../../lib/date';
import { LOCK, SEARCH } from '../../../lib/page-icons';
import { initials } from '../../../lib/panel-nav';
import { endUnfinished } from '../../../lib/unfinished';
import settings from '../Settings.module.css';
import { openAnew } from '../TestBar';
import { ControlLines } from './ControlLines';
import lines from './ControlLines.module.css';
import { AddButton, CityCell, ControlCard, ControlTable, ControlTabs, NameCell, RowButton, useControlTable } from './ControlTable';
import control from './ControlTable.module.css';
import { Fact, InfoCard, StateLine } from './InfoCard';
import login from './LoginSettings.module.css';
import { MemberFinder } from './MemberFinder';
import styles from './PrivateData.module.css';
import { ReasonDialog } from './ReasonDialog';
import { ResetToDefault } from './ResetToDefault';
import { useRefresh } from './useRefresh';
import { FIRST, type Place, useList } from './useList';

/** Answers of apps/api/src/admin/private-data.controller.ts. */
interface Chosen {
  id: string;
  name: string;
  city: string | null;
}
interface PrivateData {
  on: boolean;
  all: boolean;
  brokers: Chosen[];
}
interface PrivateLook {
  id: string;
  at: string;
  by: string;
  broker: { id: string; name: string };
  reason: string;
}
type Ask = { kind: 'add' | 'remove' | 'open'; who: Pick<Chosen, 'id' | 'name'> } | { kind: 'all'; who?: undefined } | { kind: 'off'; who?: undefined };

/**
 * Aangan control > "Broker private data" (V3-10; Phase 10.8): off from the start. First what stands now and who may be opened, then every look that was made.
 * Each step asks why and for the authenticator code; opening shows the broker's own screens for 15 minutes, only to look.
 */
export function PrivateDataScreen() {
  const { messages } = usePreferences();
  const t = messages.privateData;
  const wide = useControlTable();
  const toast = useToast();
  const [data, setData] = useState<PrivateData | null>(null);
  const [failed, setFailed] = useState(false);
  const [tab, setTab] = useState<'brokers' | 'looks'>('brokers');
  const [finding, setFinding] = useState<'add' | 'open' | null>(null);
  const [shown, setShown] = useState<Chosen | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const load = useCallback(async () => {
    const res = await api<PrivateData>('/admin/private-data');
    setFailed(!res.ok);
    if (res.ok) setData(res.data);
  }, []);
  useRefresh(load);

  const { on = false, all = false, brokers = [] } = data ?? {};
  const ids = brokers.map((b) => b.id);
  const save = (next: { on: boolean; all?: boolean; ids?: string[] }) => (reason: string) => api('/admin/private-data', { method: 'POST', body: { all: false, ids: [], ...next, reason } });
  const tabs = <ControlTabs label={t.which} value={tab} onChange={setTab} options={(['brokers', 'looks'] as const).map((value) => ({ value, label: t.tabs[value] }))} />;
  const list = { items: data ? brokers : null, failed, load };
  const empty = all
    ? { icon: SEARCH, title: t.allTitle, sub: t.allSub, action: <Button onClick={() => setFinding('open')}>{t.openOne}</Button> }
    : { icon: LOCK, good: true, title: t.noBrokers, sub: t.noBrokersSub };
  const add = data && on && !all ? <AddButton text={t.add} onClick={() => setFinding('add')} /> : null;
  const stands = !on ? t.offNow : all ? t.allNow : brokers.length === 1 ? t.oneNow : fill(t.someNow, { n: brokers.length });

  const question = (() => {
    if (!ask) return null;
    if (ask.kind === 'all') return { title: t.allAsk, sub: t.allAskSub, button: t.everyone, danger: true, send: save({ on: true, all: true }), done: messages.settings.saved };
    if (ask.kind === 'off') return { title: t.offAsk, sub: t.offAskSub, button: t.switchOff, danger: false, send: save({ on: false }), done: messages.settings.saved };
    const { id, name } = ask.who;
    if (ask.kind === 'add') return { title: fill(t.onAsk, { name }), sub: t.onAskSub, button: t.add, danger: false, send: save({ on: true, ids: [...ids, id] }), done: t.added };
    // Without the last one it is off.
    if (ask.kind === 'remove') return { title: fill(t.removeAsk, { name }), sub: t.offAskSub, button: t.remove, danger: false, send: save({ on: ids.length > 1, ids: ids.filter((x) => x !== id) }), done: t.removed };
    return { title: fill(t.openAsk, { name }), sub: t.openAskSub, button: t.openGo, danger: false, send: (reason: string) => api(`/admin/members/${id}/look`, { method: 'POST', body: { reason, private: true } }), done: '' };
  })();

  return (
    <div className={login.page}>
      {data ? (
        <section className={`${settings.card} ${styles.state}`} aria-label={t.title}>
          <span className={styles.mark} data-on={on || undefined} aria-hidden="true">
            <Icon path={LOCK} size={24} strokeWidth={1.9} />
          </span>
          <div className={styles.words}>
            <p className={styles.now}>{stands}</p>
            <p className={settings.sub}>{on ? t.onSub : t.offSub}</p>
          </div>
          <div className={styles.does}>
            {on ? (
              <button type="button" className={settings.logout} onClick={() => setAsk({ kind: 'off' })}>
                {t.switchOff}
              </button>
            ) : (
              <Button fullWidth onClick={() => setFinding('add')}>
                {t.choose}
              </Button>
            )}
            {all ? null : (
              <Button variant="outline" fullWidth onClick={() => setAsk({ kind: 'all' })}>
                {t.everyone}
              </Button>
            )}
          </div>
        </section>
      ) : null}
      {tab === 'looks' ? (
        <Looks tabs={tabs} wide={wide} />
      ) : wide ? (
        <ControlCard head={tabs} right={add}>
          <ControlTable
            list={list}
            empty={empty}
            columns={[
              { label: t.broker, cell: (b) => <NameCell mark={initials(b.name)} name={b.name} /> },
              { label: t.city, width: 260, cell: (b) => <CityCell city={b.city} /> },
            ]}
            action={{
              label: messages.admin.action,
              width: 260,
              cell: (b) => (
                <>
                  <RowButton text={t.open} name={b.name} onClick={() => setAsk({ kind: 'open', who: b })} />
                  <RowButton text={t.remove} name={b.name} onClick={() => setAsk({ kind: 'remove', who: b })} />
                </>
              ),
            }}
          />
        </ControlCard>
      ) : (
        <div className={lines.page}>
          {tabs}
          <ControlLines list={list} add={add} empty={empty} onOpen={setShown} line={(b) => ({ mark: initials(b.name), name: b.name, sub: <p className={lines.small}>{b.city ?? '—'}</p> })} />
        </div>
      )}
      {data ? (
        <section className={`${settings.card} ${login.reset}`} aria-label={messages.reset.title}>
          <ResetToDefault sub={t.offAskSub} lines={on ? [{ label: t.title, now: stands, standard: messages.security.off }] : []} send={save({ on: false })} onDone={() => void load()} />
        </section>
      ) : null}
      {shown ? (
        <InfoCard
          mark={initials(shown.name)}
          name={shown.name}
          under={<StateLine tone="warn" text={t.fact} />}
          facts={<Fact label={t.city}>{shown.city ?? '—'}</Fact>}
          buttons={(['remove', 'open'] as const).map((kind) => (
            <Button
              key={kind}
              variant={kind === 'open' ? 'primary' : 'outline'}
              onClick={() => {
                setAsk({ kind, who: shown });
                setShown(null);
              }}
            >
              {t[kind]}
            </Button>
          ))}
          onClose={() => setShown(null)}
        />
      ) : null}
      {finding ? (
        <MemberFinder
          title={t.findTitle}
          sub={t.findSub}
          role="BROKER"
          not=""
          onPick={(m) => {
            setFinding(null);
            // One that is on the list already is opened, not added twice.
            setAsk({ kind: finding === 'open' || ids.includes(m.id) ? 'open' : 'add', who: { id: m.id, name: m.fullName } });
          }}
          onClose={() => setFinding(null)}
        />
      ) : null}
      {ask && question ? (
        <ReasonDialog
          key={ask.kind}
          title={question.title}
          sub={question.sub}
          button={question.button}
          danger={question.danger}
          send={question.send}
          onClose={() => setAsk(null)}
          onDone={() => {
            // From here on this browser shows the broker's screens.
            if (ask.kind === 'open') return void endUnfinished().then(() => openAnew('/app'));
            setAsk(null);
            toast(question.done);
            void load();
          }}
        />
      ) : null}
    </div>
  );
}

/** "Kisne, kab, kiska data dekha" (V3-10): written once, never changed. */
function Looks({ tabs, wide }: { tabs: ReactNode; wide: boolean }) {
  const { messages } = usePreferences();
  const t = messages.privateData;
  const [place, setPlace] = useState<Place>(FIRST);
  const [shown, setShown] = useState<PrivateLook | null>(null);
  const list = useList<PrivateLook>('/admin/private-data/looks', place, setPlace);
  const empty = { icon: LOCK, good: true, title: t.noLooks, sub: t.noLooksSub };
  const when = (l: PrivateLook) => `${dateText(l.at)}, ${timeText(l.at)}`;
  if (wide) {
    return (
      <ControlCard head={tabs}>
        <ControlTable
          list={list}
          empty={empty}
          columns={[
            { label: t.broker, width: 330, cell: (l) => <NameCell mark={initials(l.broker.name)} name={l.broker.name} /> },
            { label: t.why, cell: (l) => <span className={control.other}>{l.reason}</span> },
            { label: t.by, width: 200, cell: (l) => l.by },
            { label: t.when, width: 210, cell: when },
          ]}
        />
      </ControlCard>
    );
  }
  return (
    <div className={lines.page}>
      {tabs}
      <ControlLines list={list} empty={empty} onOpen={setShown} line={(l) => ({ mark: initials(l.broker.name), name: l.broker.name, sub: <p className={lines.small}>{when(l)}</p> })} />
      {shown ? (
        <InfoCard
          mark={initials(shown.broker.name)}
          name={shown.broker.name}
          under={<p className={lines.small}>{when(shown)}</p>}
          facts={
            <>
              <Fact label={t.by}>{shown.by}</Fact>
              <Fact label={t.why}>{shown.reason}</Fact>
            </>
          }
          onClose={() => setShown(null)}
        />
      ) : null}
    </div>
  );
}
