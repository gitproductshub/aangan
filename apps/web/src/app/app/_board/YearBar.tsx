import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import { todayDay } from '../../../lib/date';
import book from '../_customers/Customers.module.css';
import styles from './Reports.module.css';

const LEFT = 'M15 6l-6 6l6 6';

/** "‹ 2026-27 ›": the financial years of a report, from the first one to the running one. */
export function YearBar({ data: { year, since, months }, onPick }: { data: { year: number; since: number; months: { month: string }[] }; onPick: (year: number) => void }) {
  const t = usePreferences().messages.brokerReport;
  // The running year has no month after this one.
  const [last] = months.slice(-1);
  const running = months.length < 12 || last === undefined || last.month === `${todayDay().slice(0, 7)}-01`;
  return (
    <div className={`${book.card} ${styles.yearBar}`}>
      <button type="button" aria-label={t.prev} disabled={year <= since} onClick={() => onPick(year - 1)}>
        <Icon path={LEFT} size={20} strokeWidth={2.2} />
      </button>
      <p>
        <b>{`${year}-${String(year + 1).slice(2)}`}</b>
        <span>{fill(t.fromTo, { a: `01/04/${year}`, b: `31/03/${year + 1}` })}</span>
      </p>
      <button type="button" aria-label={t.next} disabled={running} onClick={() => onPick(year + 1)}>
        <Icon path={ICON.chevronRight} size={20} strokeWidth={2.2} />
      </button>
    </div>
  );
}
