'use client';

import { LIMITS, PAID_PLACES, type PaidPlace, PLACE_ROLES, placeHasDays, placeProblems, type PlaceTerms } from '@aangan/validation';
import { type ReactNode, useCallback, useState } from 'react';
import { Button } from '../../../components/Button';
import { Icon } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { TextField } from '../../../components/TextField';
import { useToast } from '../../../components/Toast';
import { api, type ApiResult } from '../../../lib/api';
import { rupees } from '../../../lib/money';
import styles from '../_plan/Plan.module.css';
import { PLACE_ICON, priceText } from '../_promote/promote-types';
import { ControlLines } from './ControlLines';
import lines from './ControlLines.module.css';
import { ControlCard, ControlTable, NameCell, RowButton, useControlTable } from './ControlTable';
import { Fact, InfoCard, type State, StateLine } from './InfoCard';
import { days } from './member-types';
import { ReasonDialog } from './ReasonDialog';
import { type ResetLine, ResetToDefault } from './ResetToDefault';
import { Switch } from '../../../components/Switch';
import { useRefresh } from './useRefresh';

interface PlacePrice extends PlaceTerms {
  what: PaidPlace;
  on: boolean;
}
type Places = Record<PaidPlace, PlacePrice>;
type Save = Pick<PlacePrice, 'what' | 'price' | 'days' | 'on'>;
const sendOne = ({ what, price, days: n, on }: Save, reason: string) => api<unknown>('/admin/places', { method: 'POST', body: { what, price, days: n, on, reason } });

/** Aangan control > Plans > Paid places (Phase 11.9): what a Featured place, a banner and an event cost, for how long, and whether members can take it. */
export function PlacePrices({ tabs }: { tabs: ReactNode }) {
  const { messages, locale } = usePreferences();
  const { promote, plans, panel, security } = messages;
  const t = promote.admin;
  const wide = useControlTable();
  const toast = useToast();
  const [all, setAll] = useState<{ places: Places; defaults: Places } | null>(null);
  const [failed, setFailed] = useState(false);
  const [change, setChange] = useState<PaidPlace | null>(null);
  /** Phone: the one in the card. */
  const [card, setCard] = useState<PaidPlace | null>(null);
  const load = useCallback(async () => {
    const res = await api<{ places: Places; defaults: Places }>('/admin/places');
    setFailed(!res.ok);
    if (res.ok) setAll(res.data);
  }, []);
  useRefresh(load);
  if (!all) {
    return (
      <>
        {tabs}
        {failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={5} label={messages.common.loading} />}
      </>
    );
  }
  const rows = PAID_PLACES.map((what) => ({ ...all.places[what], id: what }));
  const name = ({ what }: { what: PaidPlace }) => promote.names[what];
  const who = ({ what }: { what: PaidPlace }) => PLACE_ROLES[what].map((role) => panel.role[role]).join(', ');
  const long = (n: number | null) => (n === null ? t.day : days(n, locale));
  const state = ({ on }: PlacePrice): State => ({ tone: on ? 'ok' : 'off', text: on ? security.on : security.off });
  const back = PAID_PLACES.flatMap((what): (ResetLine & { what: PaidPlace })[] => {
    const now = all.places[what];
    const to = all.defaults[what];
    return [
      { label: t.price, now: rupees(now.price), standard: rupees(to.price) },
      { label: t.days, now: long(now.days), standard: long(to.days) },
      { label: t.onSale, now: state(now).text, standard: state(to).text },
    ].flatMap((l) => (l.now === l.standard ? [] : [{ ...l, label: `${promote.names[what]}: ${l.label}`, what }]));
  });
  /** One after another; the first that does not go through stops it, and the next try does only the rest. */
  const reset = async (reason: string): Promise<ApiResult<unknown>> => {
    let last: ApiResult<unknown> = { ok: true, data: null };
    for (const what of new Set(back.map((l) => l.what))) {
      last = await sendOne(all.defaults[what], reason);
      if (!last.ok && last.error.code !== 'NOTHING_CHANGED') break;
      last = { ok: true, data: null };
    }
    return last;
  };
  const foot = (
    <>
      <p className={wide ? styles.foot : styles.quiet}>{t.foot}</p>
      <div className={wide ? styles.placeReset : undefined}>
        <ResetToDefault lines={back} sub={t.foot} send={reset} onDone={() => void load()} />
      </div>
    </>
  );
  const dialog = change ? (
    <PlaceDialog
      now={all.places[change]}
      onClose={() => setChange(null)}
      onDone={() => {
        setChange(null);
        toast(t.saved);
        void load();
      }}
    />
  ) : null;
  if (wide) {
    return (
      <>
        <ControlCard head={tabs}>
          <ControlTable
            list={{ items: rows, failed: false, load }}
            empty={{ icon: PLACE_ICON.BANNER, title: '' }}
            columns={[
              { label: t.place, cell: (r) => <NameCell square mark={<Icon path={PLACE_ICON[r.what]} size={20} />} name={name(r)} sub={who(r)} /> },
              { label: t.price, width: 130, cell: (r) => <b>{rupees(r.price)}</b> },
              { label: t.days, width: 190, cell: (r) => long(r.days) },
              { label: t.state, width: 130, cell: (r) => <StateLine {...state(r)} /> },
            ]}
            action={{ label: messages.admin.action, width: 130, cell: (r) => <RowButton text={plans.change} name={name(r)} onClick={() => setChange(r.what)} /> }}
          />
          {foot}
        </ControlCard>
        {dialog}
      </>
    );
  }
  const shown = rows.find((r) => r.what === card);
  return (
    <>
      {tabs}
      <ControlLines list={{ items: rows, failed: false, load }} empty={{ icon: PLACE_ICON.BANNER, title: '' }} onOpen={(r) => setCard(r.what)} line={(r) => ({ mark: <Icon path={PLACE_ICON[r.what]} size={20} />, name: name(r), badge: state(r), sub: <p className={lines.small}>{priceText(promote, r.price, r.days, locale)}</p> })} />
      {foot}
      {dialog ??
        (shown ? (
          <InfoCard
            mark={<Icon path={PLACE_ICON[shown.what]} size={24} strokeWidth={1.8} />}
            name={name(shown)}
            under={<StateLine {...state(shown)} />}
            facts={
              <>
                <Fact label={t.price}>{rupees(shown.price)}</Fact>
                <Fact label={t.days}>{long(shown.days)}</Fact>
                <Fact label={t.who}>{who(shown)}</Fact>
              </>
            }
            buttons={[
              <Button
                key="change"
                fullWidth
                onClick={() => {
                  setCard(null);
                  setChange(shown.what);
                }}
              >
                {t.change}
              </Button>,
            ]}
            onClose={() => setCard(null)}
          />
        ) : null)}
    </>
  );
}

const wholeOf = (text: string): number => Number(text.replace(/\D/g, '') || Number.NaN);
const textOf = (n: number | null): string => (n === null || Number.isNaN(n) ? '' : String(n));

/** One place: its price, its days and ON / OFF, with the reason and the authenticator code. */
function PlaceDialog({ now, onClose, onDone }: { now: PlacePrice; onClose: () => void; onDone: () => void }) {
  const { promote, plans, security } = usePreferences().messages;
  const t = promote.admin;
  const [place, setPlace] = useState(now);
  const wrong = placeProblems(now.what, place);
  const same = place.price === now.price && place.days === now.days && place.on === now.on;
  return (
    <ReasonDialog title={`${promote.names[now.what]}: ${t.change}`} sub={t.askSub} button={security.save} blocked={same || wrong.length > 0} send={(reason) => sendOne(place, reason)} onClose={onClose} onDone={onDone}>
      <TextField star label={t.price} prefix="₹" inputMode="numeric" autoComplete="off" value={textOf(place.price)} maxLength={5} error={wrong.includes('price') ? plans.wrong.price : undefined} onChange={(e) => setPlace({ ...place, price: wholeOf(e.target.value) })} />
      {placeHasDays(now.what) ? <TextField star label={t.days} inputMode="numeric" autoComplete="off" value={textOf(place.days)} maxLength={String(LIMITS.suspendDays).length} error={wrong.includes('days') ? t.daysWrong : undefined} onChange={(e) => setPlace({ ...place, days: wholeOf(e.target.value) })} /> : null}
      <Switch label={t.onSale} on={place.on} onText={security.on} offText={security.off} onChange={(on) => setPlace({ ...place, on })} />
    </ReasonDialog>
  );
}
