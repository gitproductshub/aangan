'use client';

import { type PointerEvent, useLayoutEffect, useRef, useState } from 'react';
import { usePreferences } from '../../../components/PreferencesProvider';
import { dayDate, todayDay, weekdayName } from '../../../lib/date';
import styles from './Dashboard.module.css';

type Day = { day: string; members: number };
const TOP = 30;
const BOTTOM = 30;
const SIDE = 22;

/** A smooth line that never swings below or above the real numbers (monotone cubic). */
function smooth(p: { x: number; y: number }[]): string {
  const at = (i: number) => p[Math.min(p.length - 1, Math.max(0, i))] ?? { x: 0, y: 0 };
  const slope = (i: number) => (at(i + 1).y - at(i).y) / Math.max(1, at(i + 1).x - at(i).x);
  const tangent = (i: number) => {
    if (i === 0 || i === p.length - 1) return 0;
    const [a, b] = [slope(i - 1), slope(i)];
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  };
  return p.slice(1).reduce((d, to, i) => {
    const from = at(i);
    const third = (to.x - from.x) / 3;
    return `${d}C${from.x + third},${from.y + tangent(i) * third} ${to.x - third},${to.y - tangent(i + 1) * third} ${to.x},${to.y}`;
  }, `M${at(0).x},${at(0).y}`);
}

/**
 * New members per day (design-reference/superadmin-dashboard). A week: the number over every day. Longer: only the highest
 * day and the last, the others under the finger or the mouse. A long range has one point per month, "12/2026". The same
 * numbers stand in a hidden table for screen readers.
 */
export function JoinedChart({ days, by, label }: { days: Day[]; by: 'day' | 'month'; label: string }) {
  const { messages, locale } = usePreferences();
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 326, h: 190 });
  const [near, setNear] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const measure = () => el.clientWidth > 0 && setSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  const week = days.length <= 7;
  const last = days.length - 1;
  const nameOf = (day = '') => (by === 'month' ? dayDate(day).slice(3) : dayDate(day));
  const today = by === 'day' && days[last]?.day === todayDay();
  const highest = Math.max(...days.map((d) => d.members));
  // An even top, so the line in the middle is a whole number too.
  const top = Math.max(2, highest + (highest % 2));
  const base = size.h - BOTTOM;
  const step = (size.w - 2 * SIDE) / Math.max(1, last);
  const points = days.map((d, i) => ({ x: last === 0 ? size.w / 2 : SIDE + i * step, y: base - (d.members / top) * (base - TOP) }));
  const line = smooth(points);
  const peak = days.findIndex((d) => d.members === highest);
  const numbers = week ? days.map((_, i) => i) : [...new Set(highest > 0 && peak < last - 2 ? [peak, last] : [last])];
  const names = week && (by === 'day' || last < 4) ? days.map((_, i) => i) : [0, Math.round(last / 2), last];
  const shown = near === null ? undefined : days[near];
  const find = (e: PointerEvent) => {
    const x = e.clientX - (box.current?.getBoundingClientRect().left ?? 0);
    setNear(Math.min(last, Math.max(0, Math.round((x - SIDE) / step))));
  };

  return (
    <div ref={box} className={styles.chart} onPointerMove={find} onPointerDown={find} onPointerLeave={() => setNear(null)}>
      <svg width={size.w} height={size.h} aria-hidden="true">
        <defs>
          <linearGradient id="joined-fill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="var(--brand)" stopOpacity="0.24" />
            <stop offset="1" stopColor="var(--brand)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {week && today ? <rect className={styles.chartToday} x={(points[last]?.x ?? 0) - SIDE + 1} y={0} width={2 * SIDE - 2} height={size.h} rx={12} /> : null}
        {[TOP, (TOP + base) / 2, base].map((y) => (
          <line key={y} className={styles.chartGrid} x1={0} x2={size.w} y1={y} y2={y} />
        ))}
        <path d={`${line}L${points[last]?.x},${base}L${points[0]?.x},${base}Z`} fill="url(#joined-fill)" />
        <path d={line} className={styles.chartLine} />
        {near !== null ? <line className={styles.chartHair} x1={points[near]?.x} x2={points[near]?.x} y1={TOP} y2={base} /> : null}
        {points.map((p, i) => (week || i === last || i === near ? <circle key={i} cx={p.x} cy={p.y} r={i === last ? 5.5 : 4.3} className={i === last ? styles.chartLast : styles.chartDot} /> : null))}
        {numbers.map((i) => (
          <text key={i} x={points[i]?.x} y={(points[i]?.y ?? 0) - 11} className={styles.chartNumber}>
            {days[i]?.members}
          </text>
        ))}
        {names.map((i) => (
          <text key={i} x={(week && by === 'day') || i > 0 ? points[i]?.x : Math.max(38, points[i]?.x ?? 0)} y={size.h - 9} className={i === last && today ? `${styles.chartName} ${styles.chartNow}` : styles.chartName}>
            {i === last && today ? messages.admin.today : week && by === 'day' ? weekdayName(days[i]?.day ?? '', locale, 'short') : nameOf(days[i]?.day)}
          </text>
        ))}
      </svg>
      {shown && near !== null ? (
        <div className={styles.tip} style={{ left: Math.min(size.w - 64, Math.max(64, points[near]?.x ?? 0)) }}>
          <b>{shown.members}</b>
          {nameOf(shown.day)}
        </div>
      ) : null}
      <table className="visually-hidden">
        <caption>{label}</caption>
        <tbody>
          {days.map((d) => (
            <tr key={d.day}>
              <th scope="row">{nameOf(d.day)}</th>
              <td>{d.members}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
