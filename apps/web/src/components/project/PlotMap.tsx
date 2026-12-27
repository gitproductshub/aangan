'use client';

import { UNIT_STATES, type UnitState } from '@aangan/validation';
import { useState } from 'react';
import { fill } from '../../i18n/config';
import { usePreferences } from '../PreferencesProvider';
import { type Plot, plotRows, sizeText } from './plots';
import styles from './PlotMap.module.css';

/** So many before "Show all": a map of 300 plots does not push the rest of the page away. */
const FIRST = 60;

/**
 * The map of the plots (P3 "Plot-wise availability map"; Phase 7.4): every plot with number, size and status, row by row as they stand on the
 * land. The same for everybody; only the developer himself can tap one (`onPick`).
 */
export function PlotMap<T extends Plot>({ plots, onPick }: { plots: readonly T[]; onPick?: (plot: T) => void }) {
  const { project: t } = usePreferences().messages;
  const [all, setAll] = useState(false);
  /** Tapped in the legend of his own map: the others step back. */
  const [only, setOnly] = useState<UnitState | null>(null);
  const cut = !onPick && !all && plots.length > FIRST + 12;
  const rows = plotRows(plots);
  let room = cut ? FIRST : Infinity;
  const shown = rows.flatMap(({ row, plots: own }) => {
    const part = own.slice(0, Math.max(0, room));
    room -= part.length;
    return part.length ? [{ row, plots: part, n: own.length }] : [];
  });
  return (
    <div className={styles.map}>
      <ul className={styles.legend}>
        {UNIT_STATES.map((state) => {
          const inside = (
            <>
              <span data-state={state} aria-hidden="true" />
              {t.states[state]}{' '}
              <b>{plots.filter((p) => p.status === state).length}</b>
            </>
          );
          return (
            <li key={state}>
              {onPick ? (
                <button type="button" aria-pressed={only === state} onClick={() => setOnly(only === state ? null : state)}>
                  {inside}
                </button>
              ) : (
                inside
              )}
            </li>
          );
        })}
      </ul>
      {shown.map(({ row, plots: own, n }) => (
        <section key={row} aria-label={row ? fill(t.plotRow, { r: row }) : t.kinds.PLOT}>
          {row ? (
            <p className={styles.row}>
              {fill(t.plotRow, { r: row })}
              <span>{fill(t.plotCount, { n })}</span>
            </p>
          ) : null}
          <ul className={styles.plots}>
            {own.map((p) => {
              const size = p.area ? sizeText('PLOT', p.area, t) : null;
              const label = [fill(t.plotNo, { n: p.name }), size, t.states[p.status]].filter(Boolean).join(', ');
              const inside = (
                <>
                  <b>{p.name}</b>
                  <span>{size ?? '\u00a0'}</span>
                </>
              );
              return (
                <li key={p.name}>
                  {onPick ? (
                    <button type="button" className={styles.plot} data-state={p.status} data-dim={(only !== null && only !== p.status) || undefined} aria-label={label} onClick={() => onPick(p)}>
                      {inside}
                    </button>
                  ) : (
                    <span className={styles.plot} data-state={p.status} role="img" aria-label={label}>
                      {inside}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {cut ? (
        <button type="button" className={styles.more} onClick={() => setAll(true)}>
          {fill(t.plotsAll, { n: plots.length })}
        </button>
      ) : null}
      {onPick ? null : <p className={styles.note}>{t.plotNote}</p>}
    </div>
  );
}
