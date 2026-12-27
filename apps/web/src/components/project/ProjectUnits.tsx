'use client';

import { fill } from '../../i18n/config';
import { priceText, numberText } from '../../lib/money';
import { Icon } from '../icons';
import { usePreferences } from '../PreferencesProvider';
import { Part } from '../property/PropertyLook';
import { KIND_ICON, type LookedProject, typeText } from './project-look';
import { yards } from './plots';
import styles from './Project.module.css';

const TAG = 'M4 4h8l8 8l-8 8l-8-8zM8 8h.01';
const COINS = 'M4 7h16v10H4zM12 10a2 2 0 1 0 0 4a2 2 0 0 0 0-4';
const span = ([from, to]: [number, number], word: (n: number) => string) => (from === to ? word(from) : `${word(from)} – ${word(to)}`);

/** What there is to buy, kind by kind: size, price and how many are free (never which one), and when how much is paid. */
export function ProjectUnits({ project: { units, plan }, panel }: { project: Pick<LookedProject, 'units' | 'plan'>; panel: boolean }) {
  const { project: t, site, property } = usePreferences().messages;
  return (
    <>
      {units.types.length ? (
        <Part sub={panel} icon={TAG} title={t.units}>
          <ul className={styles.types}>
            {units.types.map((u) => (
              <li key={`${u.kind} ${u.bhk}`}>
                <span className={styles.typeIcon} aria-hidden="true">
                  <Icon path={KIND_ICON[u.kind]} size={20} strokeWidth={1.7} />
                </span>
                <span className={styles.typeName}>
                  <b>{typeText(u, t, property)}</b>
                  {u.area ? <span>{fill(u.kind === 'PLOT' ? t.sqyd : t.sqft, { n: span(u.area, (n) => numberText(u.kind === 'PLOT' ? yards(n) : n)) })}</span> : null}
                </span>
                <span className={styles.typePrice}>
                  {u.price ? <b>{span(u.price, (n) => priceText(n, site.money))}</b> : null}
                  <span data-none={u.free === 0 || undefined}>{u.free ? fill(t.free, { n: u.free, m: u.total }) : t.noneFree}</span>
                </span>
              </li>
            ))}
          </ul>
        </Part>
      ) : null}
      {plan.length ? (
        <Part sub={panel} icon={COINS} title={t.payPlan}>
          <ol className={styles.plan}>
            {plan.map((s, i) => (
              <li key={i}>
                <span>{s.what}</span>
                <span className={styles.share} style={{ width: `${s.percent}%` }} aria-hidden="true" />
                <b>{s.percent}%</b>
              </li>
            ))}
          </ol>
          <p className={styles.money}>{site.one.money}</p>
        </Part>
      ) : null}
    </>
  );
}
