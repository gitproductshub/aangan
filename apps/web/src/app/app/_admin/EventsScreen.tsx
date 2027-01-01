'use client';

import Link from 'next/link';
import { type ReactNode, useCallback, useState } from 'react';
import { Button } from '../../../components/Button';
import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import { api } from '../../../lib/api';
import { eventDays, eventHours, eventWhen } from '../../../lib/event-when';
import { ADD_ICON } from '../../../lib/panel-nav';
import { nameIn } from '../_property/property-types';
import banners from './Banners.module.css';
import { ControlLines } from './ControlLines';
import lines from './ControlLines.module.css';
import { AddButton, ControlCard, ControlTable, ControlTabs, NameCell, RowButton, useControlTable } from './ControlTable';
import control from './ControlTable.module.css';
import { type AdminEvent, EVENT_TABS, type EventTab } from './event-types';
import { EventDialog } from './EventDialog';
import styles from './Events.module.css';
import { Fact, InfoCard, type State, StateLine } from './InfoCard';
import { adminErrorText } from './member-types';
import members from './Members.module.css';
import { ReasonDialog } from './ReasonDialog';
import { FIRST, type Place, useList } from './useList';
import { useRefresh } from './useRefresh';

/** Super Admin > Events (P1 "Event aur expo management", "seminar events"; Phase 10.13): offers, expos and seminars of the website. */
export function EventsScreen() {
  const { messages, locale } = usePreferences();
  const { events: t, banners: b, site, admin: a } = messages;
  const toast = useToast();
  const wide = useControlTable();
  const [tab, setTab] = useState<EventTab>('next');
  const [place, setPlace] = useState<Place>(FIRST);
  const [numbers, setNumbers] = useState<Record<EventTab, number> | null>(null);
  const [form, setForm] = useState<{ event?: AdminEvent } | null>(null);
  const [away, setAway] = useState<AdminEvent | null>(null);
  /** Phone: the event in the card. */
  const [card, setCard] = useState<string | null>(null);
  const loadNumbers = useCallback(async () => {
    const res = await api<Record<EventTab, number>>('/admin/events/numbers');
    if (res.ok) setNumbers(res.data);
  }, []);
  useRefresh(loadNumbers);
  const list = useList<AdminEvent>(`/admin/events?tab=${tab}`, place, setPlace);

  const again = () => {
    void list.load();
    void loadNumbers();
  };
  const done = (text: string, undo?: () => void) => {
    setForm(null);
    setAway(null);
    toast(text, undo);
    again();
  };
  const flip = async (e: AdminEvent) => {
    const res = await api(`/admin/events/${e.id}/${e.shown ? 'off' : 'on'}`, { method: 'POST' });
    toast(res.ok ? messages.settings.saved : adminErrorText(messages, res));
    again();
  };
  const nameOf = (e: AdminEvent) => nameIn(e.title, locale);
  const kindOf = (e: AdminEvent) => [site.program.kinds[e.kind], e.by, e.paid && messages.promote.admin.paidPlace].filter(Boolean).join(' · ');
  const whereOf = (e: AdminEvent) => (e.city ? nameIn(e.city, locale) : site.program.everywhere);
  const stateOf = (e: AdminEvent): State => (tab === 'over' ? { tone: 'off', text: t.tabs.over } : e.shown ? { tone: 'ok', text: b.on } : { tone: 'off', text: b.off });
  const picture = (e: AdminEvent, size = 20): ReactNode => (e.photo ? <img src={e.photo.small} alt="" className={banners.thumb} /> : <Icon path={ADD_ICON.visit} size={size} />);
  const choose = (next: EventTab) => {
    setTab(next);
    setPlace(FIRST);
    setCard(null);
  };
  const tabs = <ControlTabs label={t.title} value={tab} onChange={choose} options={EVENT_TABS.map((value) => ({ value, label: numbers?.[value] ? `${t.tabs[value]} (${numbers[value]})` : t.tabs[value] }))} />;
  const add = <AddButton text={t.add} onClick={() => setForm({})} />;
  const empty = { icon: ADD_ICON.visit, title: t.none[tab][0] ?? '', sub: t.none[tab][1] };
  const note = (
    <p className={`${banners.note} ${wide ? styles.under : ''}`}>
      {t.note}{' '}
      <Link href="/events" prefetch={false}>
        {t.see}
        <Icon path={ICON.chevronRight} size={14} strokeWidth={2.4} />
      </Link>
    </p>
  );
  const shown = list.items?.find((e) => e.id === card);
  return (
    <div className={wide ? `${members.page} ${control.page}` : lines.page}>
      {wide ? (
        <ControlCard head={tabs} right={add}>
          {note}
          <ControlTable
            list={list}
            empty={empty}
            columns={[
              { label: t.one, cell: (e) => <NameCell square mark={picture(e)} name={nameOf(e)} sub={kindOf(e)} /> },
              {
                label: site.program.when,
                width: 210,
                cell: (e) => (
                  <span className={control.date}>
                    {eventDays(e)}
                    <span className={styles.two}>{eventHours(e)}</span>
                  </span>
                ),
              },
              {
                label: site.program.where,
                width: 190,
                cell: (e) => (
                  <span className={control.small}>
                    {whereOf(e)}
                    <span className={styles.two}>{e.place}</span>
                  </span>
                ),
              },
              { label: b.state, width: 105, cell: (e) => <StateLine {...stateOf(e)} /> },
            ]}
            action={{
              label: a.action,
              width: 300,
              cell: (e) => (
                <>
                  {tab === 'next' ? <RowButton text={e.shown ? b.turnOff : b.turnOn} name={nameOf(e)} onClick={() => void flip(e)} /> : null}
                  <RowButton text={b.change} name={nameOf(e)} onClick={() => setForm({ event: e })} />
                  <RowButton text={b.remove} name={nameOf(e)} onClick={() => setAway(e)} />
                </>
              ),
            }}
          />
        </ControlCard>
      ) : (
        <>
          {tabs}
          <ControlLines
            list={list}
            add={add}
            strip={note}
            empty={empty}
            onOpen={(e) => setCard(e.id)}
            line={(e) => ({ mark: picture(e, 22), name: nameOf(e), badge: tab === 'over' ? undefined : stateOf(e), sub: <p className={lines.small}>{`${site.program.kinds[e.kind]} · ${whereOf(e)}`}</p>, third: <div className={lines.third}>{eventDays(e)}</div> })}
          />
        </>
      )}
      {shown && !form && !away ? (
        <InfoCard
          mark={picture(shown, 24)}
          name={nameOf(shown)}
          under={<StateLine {...stateOf(shown)} />}
          facts={
            <>
              <Fact label={t.kind}>{site.program.kinds[shown.kind]}</Fact>
              <Fact label={site.program.when}>{eventWhen(shown)}</Fact>
              <Fact label={t.city}>{whereOf(shown)}</Fact>
              {shown.place ? <Fact label={t.place}>{shown.place}</Fact> : null}
              {shown.by ? <Fact label={site.program.by}>{shown.by}</Fact> : null}
              {shown.paid ? <Fact label={messages.promote.admin.payState}>{messages.promote.admin.paidPlace}</Fact> : null}
              {shown.link ? <Fact label={b.link}>{shown.link}</Fact> : null}
            </>
          }
          text={<p className={styles.words}>{nameIn(shown.about, locale)}</p>}
          buttons={[
            tab === 'next' ? (
              <Button key="flip" variant="secondary" fullWidth onClick={() => void flip(shown)}>
                {shown.shown ? b.turnOff : b.turnOn}
              </Button>
            ) : (
              <Button key="away" variant="secondary" fullWidth onClick={() => setAway(shown)}>
                {b.remove}
              </Button>
            ),
            <Button key="change" fullWidth onClick={() => setForm({ event: shown })}>
              {b.change}
            </Button>,
          ]}
          onClose={() => setCard(null)}
        >
          {tab === 'next' ? (
            <div className={banners.more}>
              <button type="button" className={banners.remove} onClick={() => setAway(shown)}>
                {b.remove}
              </button>
            </div>
          ) : null}
        </InfoCard>
      ) : null}
      {form ? <EventDialog event={form.event} onClose={() => setForm(null)} onDone={() => done(messages.settings.saved)} /> : null}
      {away ? (
        <ReasonDialog
          title={t.removeTitle}
          sub={t.removeSub}
          button={b.remove}
          noReason
          danger
          send={() => api(`/admin/events/${away.id}/remove`, { method: 'POST' })}
          onClose={() => setAway(null)}
          onDone={() => {
            const { id } = away;
            setCard(null);
            done(t.removed, async () => {
              const res = await api(`/admin/events/${id}/restore`, { method: 'POST' });
              done(res.ok ? messages.common.undone : adminErrorText(messages, res));
            });
          }}
        />
      ) : null}
    </div>
  );
}
