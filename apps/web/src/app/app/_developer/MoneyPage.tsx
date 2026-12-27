'use client';

import { MONEY_WAYS, type MoneyWay } from '@aangan/validation';
import { useCallback, useState } from 'react';
import { EmptyState } from '../../../components/EmptyState';
import { Badge } from '../../../components/Chip';
import { Icon } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { dayDate } from '../../../lib/date';
import { REFRESH_EVENT } from '../../../lib/live';
import { priceText, rupees } from '../../../lib/money';
import { ControlLines } from '../_admin/ControlLines';
import { AddButton, type Column, ControlCard, ControlTable, ControlTabs, NameCell, RowButton, useControlTable } from '../_admin/ControlTable';
import { Fact, InfoCard, StateLine } from '../_admin/InfoCard';
import members from '../_admin/Members.module.css';
import { FIRST, type Place, useList } from '../_admin/useList';
import { useRefresh } from '../_admin/useRefresh';
import board from '../_builder/CompanyBoard.module.css';
import { AskCard } from '../_property/AskCard';
import units from '../_projects/Units.module.css';
import { useMember } from '../member-context';
import { OnlyYou } from './LandParts';
import { EntryDialog, PlanCostDialog } from './MoneyDialogs';
import { type MoneyLine, type MoneyOverview, RUPEE, WAY_TONE, workFail } from './money-types';
import styles from './Money.module.css';

type Open = { is: 'plan' | 'add' } | { is: 'one' | 'change' | 'remove'; entry: MoneyLine } | null;

/** "Project financial overview" (P3 Project; Phase 7.5). Only this developer has it; Super Admin sees the same page without the buttons. */
export function MoneyPage({ id }: { id: string }) {
  const { messages } = usePreferences();
  const { projectMoney: t, site } = messages;
  const toast = useToast();
  const wide = useControlTable();
  const looks = useMember().role === 'SUPER_ADMIN';
  const [data, setData] = useState<MoneyOverview | null>(null);
  const [failed, setFailed] = useState<'gone' | 'load' | null>(null);
  const [show, setShow] = useState<'ALL' | MoneyWay>('ALL');
  const [place, setPlace] = useState<Place>(FIRST);
  const [open, setOpen] = useState<Open>(null);
  const base = looks ? `/admin/project-money/${id}` : `/developer/projects/${id}/money`;
  const load = useCallback(async () => {
    const res = await api<MoneyOverview>(base);
    setFailed(res.ok ? null : res.status === 404 || res.status === 400 ? 'gone' : 'load');
    if (res.ok) setData(res.data);
  }, [base]);
  useRefresh(load);
  const list = useList<MoneyLine>(`${base}/entries${show === 'ALL' ? '' : `?way=${show}`}`, place, setPlace);
  if (failed === 'gone') return <EmptyState title={messages.project.gone} />;
  if (!data) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={4} label={messages.common.loading} />;

  const short = (n: number) => priceText(n, site.money);
  const left = data.in - data.out;
  const over = data.plan !== null && data.out > data.plan;
  const some = data.out + data.in > 0;
  const { SOLD, BOOKED, AVAILABLE } = data.units;
  const all = SOLD.n + BOOKED.n + AVAILABLE.n;
  const done = (text: string, undo?: () => void) => {
    setOpen(null);
    toast(text, undo);
    window.dispatchEvent(new Event(REFRESH_EVENT));
  };
  const post = (path: string) => api(`${base}/${path}`, { method: 'POST', body: {} });
  const remove = async (entry: MoneyLine): Promise<string | null> => {
    const res = await post(`${entry.id}/remove`);
    // Already deleted on another device: that is what was asked.
    if (!res.ok && res.error.code !== 'MONEY_GONE') return workFail(res.error.code, messages);
    const back = async () => {
      const again = await post(`${entry.id}/restore`);
      done(again.ok ? messages.common.undone : workFail(again.error.code, messages));
    };
    done(t.deleted, res.ok ? () => void back() : undefined);
    return null;
  };
  const add = looks || !some ? undefined : <AddButton text={t.add} onClick={() => setOpen({ is: 'add' })} />;
  const tabs = <ControlTabs label={t.entries} options={(['ALL', ...MONEY_WAYS] as const).map((value) => ({ value, label: value === 'ALL' ? t.all : t.ways[value] }))} value={show} onChange={(next) => { setPlace(FIRST); setShow(next); }} />;
  const empty = some
    ? { icon: RUPEE, title: t.nothing }
    : {
        icon: RUPEE,
        title: t.none,
        sub: looks ? undefined : t.noneSub,
        action: looks ? undefined : <AddButton text={t.add} onClick={() => setOpen({ is: 'add' })} />,
      };
  const amount = (e: MoneyLine) => <b data-way={e.way} className={styles.amount}>{`${e.way === 'IN' ? '+' : '−'} ${rupees(e.amount)}`}</b>;
  const columns: Column<MoneyLine>[] = [
    { label: t.day, width: 130, cell: (e) => dayDate(e.day) },
    { label: t.what, cell: (e) => <NameCell square mark={<Icon path={RUPEE} size={17} />} name={t.for[e.what]} sub={e.note} /> },
    { label: t.way, width: 150, cell: (e) => <Badge tone={WAY_TONE[e.way]}>{t.ways[e.way]}</Badge> },
    { label: t.amount, width: 200, cell: amount },
  ];
  const action: Column<MoneyLine> = { label: messages.admin.action, width: 110, cell: (e) => <RowButton text={messages.admin.view} name={t.for[e.what]} onClick={() => setOpen({ is: 'one', entry: e })} /> };
  return (
    <div className={board.board}>
      <div className={board.two}>
        <section className={board.card} aria-label={t.paid}>
          <h2 className={styles.head}>
            {t.paid}
            {looks ? null : (
              <button type="button" className={units.planButton} onClick={() => setOpen({ is: 'plan' })}>
                {data.plan === null ? t.planAdd : t.planChange}
              </button>
            )}
          </h2>
          <p className={board.big}>
            <b title={rupees(data.out)}>{short(data.out)}</b>
            {data.plan === null ? null : fill(t.ofPlan, { p: short(data.plan) })}
          </p>
          {data.plan === null ? null : (
            <>
              <div className={styles.meter} data-over={over || undefined} role="img" aria-label={`${Math.round((data.out / data.plan) * 100)}%`}>
                <i style={{ width: `${Math.min(100, (data.out / data.plan) * 100)}%` }} />
              </div>
              <p className={styles.planLine} data-over={over || undefined}>
                {fill(over ? t.over : t.under, { p: short(Math.abs(data.plan - data.out)) })}
              </p>
            </>
          )}
          <dl className={styles.pair}>
            <div>
              <dt>{t.came}</dt>
              <dd title={rupees(data.in)}>{short(data.in)}</dd>
            </div>
            <div data-minus={left < 0 || undefined}>
              <dt>{left < 0 ? t.short : t.left}</dt>
              <dd title={rupees(Math.abs(left))}>{short(Math.abs(left))}</dd>
            </div>
          </dl>
        </section>
        <section className={board.card} aria-label={t.worth}>
          <h2 className={styles.head}>{t.worth}</h2>
          <p className={board.big}>
            <b title={rupees(SOLD.worth + BOOKED.worth)}>{short(SOLD.worth + BOOKED.worth)}</b>
            {t.worthSub}
          </p>
          {all ? (
            <div className={board.bar} aria-hidden="true">
              {([[AVAILABLE.n, 'free'], [BOOKED.n, 'booked'], [SOLD.n, 'sold']] as const).map(([n, state]) => (n ? <i key={state} data-state={state} style={{ flexGrow: n }} /> : null))}
            </div>
          ) : null}
          <dl className={`${board.legend} ${styles.worths}`}>
            {([[AVAILABLE, 'free', 'AVAILABLE'], [BOOKED, 'booked', 'BOOKED'], [SOLD, 'sold', 'SOLD']] as const).map(([{ n, worth }, state, name]) => (
              <div key={state}>
                <dt data-state={state}>{messages.project.states[name]}</dt>
                <dd>
                  {n}
                  <small>{worth ? short(worth) : '–'}</small>
                </dd>
              </div>
            ))}
          </dl>
          {data.units.open ? <p className={styles.small}>{fill(t.noPrice, { n: data.units.open })}</p> : null}
        </section>
        {MONEY_WAYS.map((way) =>
          data.by[way].length ? (
            <section key={way} className={board.card} aria-label={t.byWay[way]}>
              <h2 className={styles.head}>{t.byWay[way]}</h2>
              <ul className={styles.by} data-way={way}>
                {data.by[way].map((s) => (
                  <li key={s.what}>
                    <span>{t.for[s.what]}</span>
                    <b title={rupees(s.amount)}>{short(s.amount)}</b>
                    <i aria-hidden="true">
                      <i style={{ width: `${Math.max(2, (s.amount / (data.by[way][0]?.amount ?? 1)) * 100)}%` }} />
                    </i>
                  </li>
                ))}
              </ul>
            </section>
          ) : null,
        )}
      </div>
      {wide ? (
        <ControlCard head={some ? tabs : <h2 className={styles.head}>{t.entries}</h2>} right={add}>
          <ControlTable list={list} columns={columns} action={action} empty={empty} />
        </ControlCard>
      ) : (
        <>
          {some ? tabs : null}
          <ControlLines
            list={list}
            add={add}
            empty={empty}
            line={(e) => ({
              mark: <Icon path={RUPEE} size={19} strokeWidth={1.9} />,
              name: t.for[e.what],
              sub: <p className={members.whoMail}>{[dayDate(e.day), e.note].filter(Boolean).join(' · ')}</p>,
              third: amount(e),
            })}
            onOpen={(entry) => setOpen({ is: 'one', entry })}
          />
        </>
      )}
      <p className={styles.small}>{t.record}</p>
      {looks ? null : <OnlyYou />}
      {open?.is === 'plan' ? <PlanCostDialog base={base} plan={data.plan} onClose={() => setOpen(null)} onDone={() => done(t.planSaved)} /> : null}
      {open?.is === 'add' || open?.is === 'change' ? <EntryDialog base={base} entry={open.is === 'change' ? open.entry : null} onClose={() => setOpen(null)} onDone={() => done(t.saved)} /> : null}
      {open?.is === 'one' ? (
        <InfoCard
          mark={<Icon path={RUPEE} size={24} strokeWidth={1.9} />}
          name={rupees(open.entry.amount)}
          under={<StateLine tone={WAY_TONE[open.entry.way]} text={t.ways[open.entry.way]} />}
          facts={
            <>
              <Fact label={t.what}>{t.for[open.entry.what]}</Fact>
              <Fact label={t.day}>{dayDate(open.entry.day)}</Fact>
              {open.entry.note ? <Fact label={t.note}>{open.entry.note}</Fact> : null}
            </>
          }
          buttons={
            looks
              ? []
              : [
                  <button key="change" type="button" className={units.other} onClick={() => setOpen({ is: 'change', entry: open.entry })}>
                    {t.change}
                  </button>,
                  <button key="remove" type="button" className={units.other} onClick={() => setOpen({ is: 'remove', entry: open.entry })}>
                    {t.delete}
                  </button>,
                ]
          }
          onClose={() => setOpen(null)}
        />
      ) : null}
      {open?.is === 'remove' ? <AskCard danger title={t.deleteAsk[0] ?? ''} sub={t.deleteAsk[1] ?? ''} button={t.delete} yes={() => remove(open.entry)} onClose={() => setOpen(null)} /> : null}
    </div>
  );
}
