'use client';

import type { ReactNode } from 'react';
import { type ListPager, ListFooter } from '../../../components/ListFooter';
import { Icon } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { type Option, OptionGroup } from '../../../components/OptionGroup';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { useMedia } from '../../../lib/useMedia';
import styles from './ControlTable.module.css';
import members from './Members.module.css';
import { PIN } from './MemberRows';

/** The screens of "Aangan control" on a computer (design-reference/superadmin-control). Smaller screens: ControlLines. */
export const useControlTable = () => useMedia('(min-width: 1200px)');

const PLUS = 'M12 5v14M5 12h14';
export const TICK = 'M5 12l5 5l10-10';

/** The tabs of such a screen: small ones on a computer, a bar as wide as the screen on a phone. */
export function ControlTabs<T extends string>(props: { label: string; options: Option<T>[]; value: T; onChange: (value: T) => void }) {
  return <OptionGroup look={useControlTable() ? 'compact' : 'tabs'} {...props} />;
}

/** The one white card of such a screen: tabs (or a title) left, search or the main button right, then the list. */
export function ControlCard({ head, right, children }: { head: ReactNode; right?: ReactNode; children: ReactNode }) {
  return (
    <div className={`${members.panel} ${styles.card}`}>
      {head || right ? (
        <div className={styles.head}>
          {head}
          {right}
        </div>
      ) : null}
      {children}
    </div>
  );
}

/** "+ Add city": the main button of the card. */
export function AddButton({ text, label, onClick }: { text: string; label?: string; onClick: () => void }) {
  return (
    <button type="button" className={styles.add} aria-label={label} onClick={onClick}>
      <AddText text={text} />
    </button>
  );
}
export function AddText({ text }: { text: string }) {
  return (
    <>
      <Icon path={PLUS} size={15} />
      {text}
    </>
  );
}

/** A small white button in the last column. */
export function RowButton({ text, name, disabled, onClick }: { text: string; name: string; disabled?: boolean; onClick: () => void }) {
  return (
    <button type="button" className={`${members.open} ${styles.rowButton}`} disabled={disabled} aria-label={`${text}: ${name}`} onClick={onClick}>
      {text}
    </button>
  );
}

/** First column: a round mark (initials, or an icon in a square), the name and a small line under it. */
export function NameCell({ mark, square, name, sub }: { mark: ReactNode; square?: boolean; name: ReactNode; sub?: ReactNode }) {
  return (
    <div className={members.who}>
      <span className={`${members.avatar} ${styles.mark} ${square ? styles.square : ''}`} aria-hidden="true">
        {mark}
      </span>
      <div className={members.whoText}>
        <p className={styles.name}>{name}</p>
        {sub ? <p className={members.whoMail}>{sub}</p> : null}
      </div>
    </div>
  );
}

export function CityCell({ city }: { city: string | null }) {
  return city ? (
    <span className={styles.city}>
      <Icon path={PIN} size={14} />
      {city}
    </span>
  ) : (
    '—'
  );
}

export interface Empty {
  icon: string;
  /** Nothing to do is good news: green. */
  good?: boolean;
  title: string;
  sub?: string;
  /** The big button: what to do now. */
  action?: ReactNode;
}
/** Nothing in the list: a small picture, what it means, what to do. */
export function Nothing({ icon, good, title, sub, action }: Empty) {
  return (
    <div className={styles.nothing}>
      <span className={`${styles.nothingIcon} ${good ? members.ok : members.info}`}>
        <Icon path={icon} size={22} />
      </span>
      <p className={styles.nothingTitle}>{title}</p>
      {sub ? <p className={styles.nothingSub}>{sub}</p> : null}
      {action ? <div className={styles.nothingAction}>{action}</div> : null}
    </div>
  );
}

export interface Column<T> {
  label: string;
  /** Width in the design (its table is 1182px wide); the column keeps this share. The first column takes the rest. */
  width?: number;
  cell: (row: T) => ReactNode;
}
const FULL = 1182;

/** Loading, failed, nothing, or the rows with their footer. The action column is there only when a row has something to do. */
export function ControlTable<T extends { id: string }>({
  list,
  low,
  columns,
  action,
  empty,
}: {
  list: { items: T[] | null; failed: boolean; load: () => unknown; pager?: ListPager };
  /** Lines with only a name: a little lower, with a smaller mark. */
  low?: boolean;
  columns: Column<T>[];
  action?: Column<T>;
  empty: Empty;
}) {
  const { messages } = usePreferences();
  if (!list.items) {
    return <div className={members.quiet}>{list.failed ? <LoadFailed onRetry={() => void list.load()} /> : <SkeletonList rows={4} label={messages.common.loading} />}</div>;
  }
  if (list.items.length === 0) return <Nothing {...empty} />;
  const buttons = action ? list.items.map(action.cell) : [];
  const last = action && buttons.some(Boolean) ? action : null;
  const fixed = [...columns, ...(last ? [last] : [])].reduce((sum, c) => sum + (c.width ?? 0), 0);
  const share = (width?: number) => ({ width: `${(((width ?? FULL - fixed) / FULL) * 100).toFixed(2)}%` });
  return (
    <>
      <table className={`${members.table} ${styles.table} ${low ? styles.low : ''}`} data-action={last ? '' : undefined}>
        <colgroup>
          {columns.map((c) => (
            <col key={c.label} style={share(c.width)} />
          ))}
          {last ? <col style={share(last.width)} /> : null}
        </colgroup>
        <thead>
          <tr>
            {[...columns, ...(last ? [last] : [])].map((c) => (
              <th key={c.label} scope="col">
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {list.items.map((row, i) => (
            <tr key={row.id}>
              {columns.map((c) => (
                <td key={c.label}>{c.cell(row)}</td>
              ))}
              {last ? (
                <td>
                  <div className={styles.buttons}>{buttons[i]}</div>
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
      {list.pager ? (
        <div className={members.foot}>
          <ListFooter {...list.pager} />
        </div>
      ) : null}
    </>
  );
}
