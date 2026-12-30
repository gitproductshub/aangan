'use client';

import { isIndianMobile, isLateHours, isSupportAnswer, isSupportTime, MOST_STAFF_DAYS, type SupportAnswer, type SupportTime, TICKET_ALWAYS, TICKET_CATEGORIES, type TicketCategory } from '@aangan/validation';
import Link from 'next/link';
import { type ReactNode, useCallback, useState } from 'react';
import { Chip, ChipGroup } from '../../../components/Chip';
import { Icon, ICON } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { PhoneField } from '../../../components/PhoneField';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SelectBox } from '../../../components/SelectBox';
import { SkeletonList } from '../../../components/Skeleton';
import { Switch } from '../../../components/Switch';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { minuteText, weekdayText } from '../../../lib/date';
import { daysText, WEEK } from '../../../lib/support-hours';
import settings from '../Settings.module.css';
import rules from './AgreementRules.module.css';
import { hoursN } from './audit-text';
import control from './Control.module.css';
import look from './Listings.module.css';
import { TickBox } from './TickBox';
import type { ResetLine } from './ResetToDefault';
import { SaveCard } from './SaveCard';
import styles from './SupportRules.module.css';
import { useRefresh } from './useRefresh';

interface Kinds {
  urgent: TicketCategory[];
  off: TicketCategory[];
}
interface Numbers {
  phone: string | null;
  whatsapp: string | null;
}
interface Staff {
  days: number;
  /** 0 = a late ticket never goes up by itself. */
  late: number;
}
/** Answer of GET /admin/support-rules. */
interface Rules {
  time: SupportTime;
  answer: SupportAnswer;
  kinds: Kinds;
  numbers: Numbers;
  staff: Staff;
}
interface CardProps<T> {
  now: T;
  standard: T;
  onSaved: () => void;
}
const send = (change: Partial<Rules>, reason: string) => api('/admin/support-rules', { method: 'POST', body: { ...change, reason } });
/** Only what is not the same. */
const lines = (all: ResetLine[]) => all.filter((l) => l.now !== l.standard);
const upTo = (n: number, from = 0) => Array.from({ length: n - from + 1 }, (_, i) => from + i);

/** Aangan control > Support (P1 "Support settings"; Phase 10.10): hours, time to answer, kinds of ticket, numbers, and the limits of staff. Each card has its own Save. */
export function SupportRules() {
  const { messages } = usePreferences();
  const t = messages.supportRules;
  const [now, setNow] = useState<(Rules & { defaults: Rules }) | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    const res = await api<Rules & { defaults: Rules }>('/admin/support-rules');
    setFailed(!res.ok);
    if (res.ok) setNow(res.data);
  }, []);
  useRefresh(load);
  if (!now) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={5} label={messages.common.loading} />;
  const { defaults } = now;
  const onSaved = () => void load();
  return (
    <div className={rules.page}>
      <div className={rules.side}>
        <TimeCard now={now.time} standard={defaults.time} onSaved={onSaved} />
        <AnswerCard now={now.answer} standard={defaults.answer} onSaved={onSaved} />
        <NumbersCard now={now.numbers} standard={defaults.numbers} onSaved={onSaved} />
      </div>
      <div className={rules.side}>
        <KindsCard now={now.kinds} standard={defaults.kinds} onSaved={onSaved} />
        <StaffCard now={now.staff} standard={defaults.staff} onSaved={onSaved} />
        <section className={settings.card} aria-label={t.more}>
          <p className={settings.heading}>{t.more}</p>
          {(
            [
              ['/app/settings/help?show=replies', t.replies],
              ['/app/settings/help', t.content],
            ] as const
          ).map(([href, text]) => (
            <Link key={href} href={href} className={`${settings.row} ${settings.link} ${look.toAll}`}>
              {text}
              <Icon path={ICON.chevronRight} size={16} />
            </Link>
          ))}
        </section>
      </div>
    </div>
  );
}

/** A choice with its name on top. */
function Choice({ label, value, options, onChange, help }: { label: string; value: number; options: { n: number; text: string }[]; onChange: (n: number) => void; help?: ReactNode }) {
  return (
    <div className={styles.choice}>
      <p>{label}</p>
      <SelectBox label={label} className={styles.box} text={options.find((o) => o.n === value)?.text ?? String(value)} value={String(value)} options={options.map((o) => ({ value: String(o.n), label: o.text }))} onChange={(v) => onChange(Number(v))} />
      {help ? <small>{help}</small> : null}
    </div>
  );
}

function useCard<T extends object>(now: T, onSaved: () => void) {
  const [changed, setChanged] = useState<Partial<T>>({});
  return {
    value: { ...now, ...changed },
    change: (next: Partial<T>) => setChanged((old) => ({ ...old, ...next })),
    saved: () => {
      setChanged({});
      onSaved();
    },
  };
}
const useWords = () => {
  const { messages, locale } = usePreferences();
  const t = messages.supportRules;
  return { t, locale, messages, base: { save: t.save, ask: t.ask, askSub: t.askSub }, days: (n: number) => (n === 1 ? t.day : fill(t.daysN, { n })) };
};

function TimeCard({ now, standard, onSaved }: CardProps<SupportTime>) {
  const { t, locale, messages, base } = useWords();
  const { value, change, saved } = useCard(now, onSaved);
  const hours = (v: SupportTime) => `${minuteText(v.opens * 60)} – ${minuteText(v.closes * 60)}`;
  const days = (v: SupportTime) => daysText(messages.supportHours, v.days, locale);
  const hour = (from: number, to: number) => upTo(to, from).map((n) => ({ n, text: minuteText(n * 60) }));
  return (
    <SaveCard<SupportTime>
      {...base}
      title={t.time}
      sub={t.timeSub}
      value={value}
      standard={standard}
      good={isSupportTime(value)}
      linesTo={(to) =>
        lines([
          { label: t.hoursLabel, now: hours(now), standard: hours(to) },
          { label: t.days, now: days(now), standard: days(to) },
        ])
      }
      send={(time, reason) => send({ time: { ...time, days: [...time.days] } }, reason)}
      onSaved={saved}
    >
      <div className={styles.two}>
        <Choice label={t.opens} value={value.opens} options={hour(0, 23)} onChange={(opens) => change({ opens, closes: Math.max(value.closes, opens + 1) })} />
        <Choice label={t.closes} value={value.closes} options={hour(value.opens + 1, 24)} onChange={(closes) => change({ closes })} />
      </div>
      <div className={styles.choice}>
        <p>{t.days}</p>
        <ChipGroup label={t.days}>
          {WEEK.map((d) => (
            // The last day cannot go.
            <Chip key={d} selected={value.days.includes(d)} disabled={value.days.length === 1 && value.days.includes(d)} onClick={() => change({ days: value.days.includes(d) ? value.days.filter((x) => x !== d) : [...value.days, d] })}>
              {weekdayText(d, locale, 'short')}
            </Chip>
          ))}
        </ChipGroup>
      </div>
    </SaveCard>
  );
}

function AnswerCard({ now, standard, onSaved }: CardProps<SupportAnswer>) {
  const { t, base, days } = useWords();
  const { value, change, saved } = useCard(now, onSaved);
  const hours = (n: number) => hoursN(t, n);
  const some = (more: number) => [...new Set([1, 2, 3, 4, 6, 8, 9, 12, 18, 24, 27, 36, 48, 72, more])].sort((a, b) => a - b).map((n) => ({ n, text: hours(n) }));
  const good = isSupportAnswer(value);
  return (
    <SaveCard<SupportAnswer>
      {...base}
      title={t.answer}
      sub={t.answerSub}
      value={value}
      standard={standard}
      good={good}
      linesTo={(to) =>
        lines([
          { label: t.urgent, now: hours(now.urgent), standard: hours(to.urgent) },
          { label: t.normal, now: hours(now.normal), standard: hours(to.normal) },
          { label: t.closeDays, now: days(now.closeDays), standard: days(to.closeDays) },
        ])
      }
      send={(answer, reason) => send({ answer }, reason)}
      onSaved={saved}
    >
      <div className={styles.two}>
        <Choice label={t.urgent} value={value.urgent} options={some(value.urgent)} onChange={(urgent) => change({ urgent })} />
        <Choice label={t.normal} value={value.normal} options={some(value.normal)} onChange={(normal) => change({ normal })} />
      </div>
      {good ? null : (
        <p className={styles.wrong} role="alert">
          {t.urgentFirst}
        </p>
      )}
      <Choice label={t.closeDays} value={value.closeDays} options={upTo(30, 1).map((n) => ({ n, text: days(n) }))} onChange={(closeDays) => change({ closeDays })} help={t.closeHint} />
    </SaveCard>
  );
}

function KindsCard({ now, standard, onSaved }: CardProps<Kinds>) {
  const { t, messages, base } = useWords();
  const { on, off } = messages.security;
  const { value, change, saved } = useCard(now, onSaved);
  const flip = (list: TicketCategory[], kind: TicketCategory, add: boolean) => (add ? [...list, kind] : list.filter((k) => k !== kind));
  const words = (v: Kinds, kind: TicketCategory) => (v.off.includes(kind) ? off : v.urgent.includes(kind) ? `${on}, ${t.isUrgent}` : on);
  return (
    <SaveCard<Kinds>
      {...base}
      title={t.kinds}
      sub={t.kindsSub}
      value={value}
      standard={standard}
      linesTo={(to) => lines(TICKET_CATEGORIES.map((k) => ({ label: messages.support.kinds[k], now: words(now, k), standard: words(to, k) })))}
      send={(kinds, reason) => send({ kinds }, reason)}
      onSaved={saved}
    >
      <ul className={styles.kinds}>
        {TICKET_CATEGORIES.map((kind) => {
          const open = !value.off.includes(kind);
          return (
            <li key={kind}>
              {TICKET_ALWAYS.includes(kind) ? (
                <p className={styles.always}>
                  {messages.support.kinds[kind]}
                  <span>{t.always}</span>
                </p>
              ) : (
                <Switch label={messages.support.kinds[kind]} on={open} onText={on} offText={off} onChange={(yes) => change({ off: flip(value.off, kind, !yes) })} />
              )}
              {open ? (
                <button type="button" role="checkbox" aria-checked={value.urgent.includes(kind)} aria-label={`${messages.support.kinds[kind]}: ${t.isUrgent}`} className={control.right} onClick={() => change({ urgent: flip(value.urgent, kind, !value.urgent.includes(kind)) })}>
                  <TickBox />
                  <span>{t.isUrgent}</span>
                </button>
              ) : null}
            </li>
          );
        })}
      </ul>
    </SaveCard>
  );
}

const digits = (number: string | null) => number?.slice(3) ?? '';
function NumbersCard({ now, standard, onSaved }: CardProps<Numbers>) {
  const { t, base } = useWords();
  const { value, change, saved } = useCard({ phone: digits(now.phone), whatsapp: digits(now.whatsapp) }, onSaved);
  const full = (d: string) => (d ? `+91${d}` : null);
  const next: Numbers = { phone: full(value.phone), whatsapp: full(value.whatsapp) };
  const words = (n: string | null) => n ?? t.none;
  return (
    <SaveCard<Numbers>
      {...base}
      title={t.numbers}
      sub={t.numbersSub}
      value={next}
      standard={standard}
      good={[value.phone, value.whatsapp].every((d) => d === '' || isIndianMobile(d))}
      linesTo={(to) =>
        lines([
          { label: t.phone, now: words(now.phone), standard: words(to.phone) },
          { label: t.whatsapp, now: words(now.whatsapp), standard: words(to.whatsapp) },
        ])
      }
      send={(numbers, reason) => send({ numbers }, reason)}
      onSaved={saved}
    >
      <PhoneField label={t.phone} autoComplete="off" value={value.phone} onChange={(phone) => change({ phone })} />
      <PhoneField label={t.whatsapp} autoComplete="off" value={value.whatsapp} onChange={(whatsapp) => change({ whatsapp })} />
    </SaveCard>
  );
}

function StaffCard({ now, standard, onSaved }: CardProps<Staff>) {
  const { t, base, days } = useWords();
  const { value, change, saved } = useCard(now, onSaved);
  const late = (n: number) => (n === 0 ? t.never : fill(t.lateN, { h: hoursN(t, n) }));
  return (
    <SaveCard<Staff>
      {...base}
      title={t.staff}
      sub={t.staffSub}
      value={value}
      standard={standard}
      linesTo={(to) =>
        lines([
          { label: t.staffDays, now: days(now.days), standard: days(to.days) },
          { label: t.late, now: late(now.late), standard: late(to.late) },
        ])
      }
      send={(staff, reason) => send({ staff }, reason)}
      onSaved={saved}
    >
      <Choice label={t.staffDays} value={value.days} options={upTo(MOST_STAFF_DAYS, 1).map((n) => ({ n, text: days(n) }))} onChange={(d) => change({ days: d })} />
      <Choice label={t.late} value={value.late} options={[...new Set([0, 1, 2, 4, 9, 18, 27, 45, value.late])].filter(isLateHours).sort((a, b) => a - b).map((n) => ({ n, text: late(n) }))} onChange={(n) => change({ late: n })} />
    </SaveCard>
  );
}
