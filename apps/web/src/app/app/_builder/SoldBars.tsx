'use client';

import { usePreferences } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import type { Messages } from '../../../i18n/en';
import { dayDate, monthName } from '../../../lib/date';
import { priceText } from '../../../lib/money';
import reports from '../_board/Reports.module.css';
import { heightOf, type Sold, type SoldMonth } from './board-types';

/** "12/2026" */
export const monthText = (month: string): string => dayDate(month).slice(3);
/** "3 sold, ₹1.2 crore" */
export const soldText = (s: Sold, { builderHome: t, site }: Messages): string => [fill(t.nSold, { n: s.n }), s.value > 0 ? priceText(s.value, site.money) : null].filter(Boolean).join(', ');

/** What was sold, a column for every month; a tap chooses one, a second tap all of them again. */
export function SoldBars({ months, chosen, onPick }: { months: SoldMonth[]; chosen: string | null; onPick: (month: string | null) => void }) {
  const { messages, locale } = usePreferences();
  const height = heightOf(months);
  const highest = Math.max(1, ...months.map(height));
  return (
    <div className={reports.bars}>
      {months.map((m) => (
        <button key={m.month} type="button" aria-pressed={m.month === chosen} aria-label={`${monthText(m.month)}: ${soldText(m, messages)}`} title={`${monthText(m.month)}: ${soldText(m, messages)}`} onClick={() => onPick(m.month === chosen ? null : m.month)}>
          <span className={reports.barRoom}>
            <i style={{ height: `${Math.max(3, (height(m) / highest) * 100)}%` }} />
          </span>
          {monthName(m.month, locale, months.length > 6 ? 'narrow' : 'short')}
        </button>
      ))}
    </div>
  );
}
