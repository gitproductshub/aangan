'use client';

import { useState } from 'react';
import { Icon } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import { monthName, todayDay } from '../../../lib/date';
import { rupees } from '../../../lib/money';
import { amountText, type BoardData, earnedLabel, lastOf, type Period, PERIODS, pointName, stepOf, tickText, trendOf } from './board-types';
import styles from './Board.module.css';
import { YearPick } from './YearPick';

const REDO = 'M4 12a8 8 0 1 0 2.4-5.700M4 4v5h5';
const RISE = 'M3 17l6-6l4 4l8-8M14 7h7v7';

export interface View {
  period: Period;
  /** null = this year. */
  year: number | null;
}

/** What came in and how it went (locked Panel-UI, Home of a broker): a line on a computer, bars on a phone. Only the commission he wrote down himself. */
export function Earnings({ data, view, wide, busy, onView }: { data: BoardData; view: View; wide: boolean; busy: boolean; onView: (view: View) => void }) {
  const t = usePreferences().messages.brokerHome;
  const [near, setNear] = useState<{ of: string; at: number } | null>(null);
  const thisYear = Number(todayDay().slice(0, 4));
  // Another time is shown: its last column is chosen again.
  const of = `${data.period} ${data.year}`;
  const chosen = near?.of === of && near.at < data.points.length ? near.at : lastOf(data);
  const choose = (at: number) => setNear({ of, at });
  const show = (next: Partial<View>) => onView({ ...view, ...next });
  const reset = () => {
    setNear(null);
    onView({ period: 'year', year: null });
  };
  const again = (
    <button type="button" className={styles.reset} aria-label={t.resetLabel} onClick={reset}>
      <Icon path={REDO} size={15} strokeWidth={2.4} />
      {t.reset}
    </button>
  );
  const periods = (
    <div role="group" aria-label={t.period} className={styles.periods}>
      {PERIODS.map((p, i) => (
        <button key={p} type="button" aria-pressed={view.period === p} onClick={() => show({ period: p, year: null })}>
          {(wide ? t.periods : t.short)[i]}
        </button>
      ))}
    </div>
  );
  const years = view.period === 'year' ? <YearPick year={view.year ?? thisYear} since={data.since} now={thisYear} wide={wide} onPick={(year) => show({ year })} /> : null;
  const trend = trendOf(data, t);
  const label = earnedLabel(data, t);
  const amount = rupees(data.earned[0]);

  if (!wide)
    return (
      <section className={styles.hero} aria-label={label} aria-busy={busy}>
        {periods}
        {years}
        <div className={styles.heroText}>
          <div className={styles.heroTop}>
            <span className={styles.heroLabel}>
              <span>
                <Icon path={RISE} size={12} strokeWidth={2.6} />
              </span>
              {label}
            </span>
            {again}
          </div>
          <div className={styles.heroAmount}>
            <p>{amount}</p>
            {trend ? <span>{trend.text}</span> : null}
          </div>
        </div>
        <Bars data={data} chosen={chosen} onChoose={choose} />
      </section>
    );
  const { total, came } = data.fees;
  const pct = total > 0 ? Math.min(100, Math.round((came / total) * 100)) : 0;
  return (
    <section className={styles.wide} aria-label={label} aria-busy={busy}>
      <div className={styles.sum}>
        <p className={styles.sumLabel}>{label}</p>
        <p className={styles.amount}>{amount}</p>
        {trend ? (
          <div>
            <span className={styles.trend} data-tone={trend.tone}>
              {trend.text}
            </span>
          </div>
        ) : null}
        <div className={styles.fees}>
          {total > 0 ? (
            <p>
              <span>{fill(t.fees, { a: rupees(total) })}</span>
              <b>{pct}%</b>
            </p>
          ) : null}
          <div className={styles.feesBar}>
            <i style={{ width: `${pct}%` }} />
          </div>
          <small>{total > 0 ? fill(t.came, { a: rupees(came) }) : t.noFees}</small>
        </div>
      </div>
      <div className={styles.chartSide}>
        <div className={styles.chartHead}>
          <h2>{t.trend}</h2>
          <div>
            {again}
            {periods}
          </div>
        </div>
        {years}
        <Line data={data} chosen={chosen} onChoose={choose} />
      </div>
    </section>
  );
}

interface ChartProps {
  data: BoardData;
  chosen: number;
  onChoose: (at: number) => void;
}

/** A tap on a bar shows its amount over it. */
function Bars({ data, chosen, onChoose }: ChartProps) {
  const { messages, locale } = usePreferences();
  const highest = Math.max(1, ...data.points.map((p) => p.amount ?? 0));
  const many = data.points.length > 7;
  const side = many ? 3 : 1;
  return (
    <div className={styles.barsBox}>
      <div className={styles.bars} data-many={many || undefined}>
        {data.points.map(({ day, amount }, i) => {
          const on = i === chosen;
          const height = Math.max(8, Math.round(((amount ?? 0) / highest) * 92));
          const name = pointName(data, day, locale);
          return (
            <button key={day} type="button" aria-pressed={on} aria-label={`${name} ${amountText(amount)}`} disabled={amount === null} onClick={() => onChoose(i)}>
              <span className={styles.barRoom}>
                {on ? (
                  <span className={styles.barTip} data-side={i < side ? 'left' : i >= data.points.length - side ? 'right' : undefined} style={{ bottom: height + 8 }}>
                    {many ? `${name} · ${amountText(amount)}` : amountText(amount)}
                  </span>
                ) : null}
                <span className={styles.bar} style={{ height }} />
              </span>
              <span className={styles.barName}>{many ? monthName(day, locale, 'narrow') : name}</span>
            </button>
          );
        })}
      </div>
      <p>{messages.brokerHome.tapBar}</p>
    </div>
  );
}

const [W, H] = [600, 180];

/** A smooth line over even steps; the mouse (or Tab) chooses the column whose amount is shown. It ends today: what is still to come has no line. */
function Line({ data, chosen, onChoose }: ChartProps) {
  const { locale } = usePreferences();
  const step = stepOf(Math.max(...data.points.map((p) => p.amount ?? 0)));
  const n = data.points.length;
  const at = data.points.flatMap(({ amount }, i) => (amount === null ? [] : [{ x: ((i + 0.5) * W) / n, y: H - (amount / (3 * step)) * H }]));
  const [first, last] = [at[0], at.at(-1)];
  const line = at.reduce((d, to, i) => {
    const from = at[i - 1];
    if (!from) return `M${to.x} ${to.y}`;
    const half = (to.x - from.x) / 2;
    return `${d} C${from.x + half} ${from.y} ${to.x - half} ${to.y} ${to.x} ${to.y}`;
  }, '');
  return (
    <div className={styles.lineBox}>
      <div className={styles.ticks} aria-hidden="true">
        {[3, 2, 1, 0].map((k) => (
          <span key={k}>{tickText(k * step)}</span>
        ))}
      </div>
      <div className={styles.plotSide}>
        <div className={styles.plot} onMouseLeave={() => onChoose(lastOf(data))}>
          <div className={styles.grid} aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
          </div>
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <linearGradient id="earned-fill" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor="var(--brand)" stopOpacity="0.22" />
                <stop offset="1" stopColor="var(--brand)" stopOpacity="0" />
              </linearGradient>
            </defs>
            <path d={`${line} L${last?.x} ${H} L${first?.x} ${H} Z`} fill="url(#earned-fill)" />
            <path d={line} className={styles.line} vectorEffect="non-scaling-stroke" />
          </svg>
          {data.points.map(({ day, amount }, i) => {
            if (amount === null) return null;
            const on = i === chosen;
            const top = `${(1 - amount / (3 * step)) * 100}%`;
            const name = pointName(data, day, locale);
            return (
              <button
                key={day}
                type="button"
                className={styles.column}
                style={{ left: `${(i * 100) / n}%`, width: `${100 / n}%` }}
                aria-label={`${name} ${amountText(amount)}`}
                aria-pressed={on}
                onMouseEnter={() => onChoose(i)}
                onFocus={() => onChoose(i)}
                onClick={() => onChoose(i)}
              >
                {on ? <span className={styles.guide} style={{ top }} /> : null}
                <span className={styles.dot} style={{ top }} />
                {on ? (
                  <span className={styles.tip} data-side={i === 0 ? 'left' : i === n - 1 ? 'right' : undefined} style={{ top }}>
                    <small>{name}</small>
                    <b>{amountText(amount)}</b>
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
        <div className={styles.names} aria-hidden="true">
          {data.points.map(({ day }, i) => (
            <span key={day} data-on={i === chosen || undefined}>
              {pointName(data, day, locale)}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
