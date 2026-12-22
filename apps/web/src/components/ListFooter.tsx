'use client';

import { fill } from '../i18n/config';
import { Icon, ICON } from './icons';
import styles from './ListFooter.module.css';
import { pagerItems } from './pages';
import { useMessages } from './PreferencesProvider';
import { SelectBox } from './SelectBox';

export interface ListPager {
  page: number;
  pages: number;
  /** First and last row on the screen, and all rows. */
  from: number;
  to: number;
  total: number;
  onPage: (page: number) => void;
  rows: number;
  choices: readonly number[];
  onRows: (rows: number) => void;
}

/**
 * Under every list and table of the panels (V5-33, V5-35): "Showing 1–20 of 128", page numbers in the middle, records per
 * page on the right; on a phone the page numbers and below them the records per page.
 */
export function ListFooter({ page, pages, from, to, total, onPage, rows, choices, onRows }: ListPager) {
  const t = useMessages().pagination;
  if (total === 0) return null;
  return (
    <div className={styles.foot}>
      <span className={styles.showing}>{fill(t.showing, { a: from, b: to, n: total })}</span>
      {pages > 1 ? (
        <nav aria-label={t.label} className={styles.nav}>
          <button type="button" className={styles.step} aria-label={t.prev} disabled={page <= 1} onClick={() => onPage(page - 1)}>
            <Icon path={ICON.chevronLeft} size={14} strokeWidth={2.4} />
          </button>
          {pagerItems(page, pages).map((item, i) =>
            item === 'gap' ? (
              <span key={`gap-${i}`} className={styles.step} aria-hidden="true">
                …
              </span>
            ) : (
              <button
                key={item.page}
                type="button"
                className={item.wideOnly ? `${styles.step} ${styles.wideOnly}` : styles.step}
                aria-current={item.page === page ? 'page' : undefined}
                aria-label={`${t.page} ${item.page}`}
                onClick={() => item.page !== page && onPage(item.page)}
              >
                {item.page}
              </button>
            ),
          )}
          <button type="button" className={styles.step} aria-label={t.next} disabled={page >= pages} onClick={() => onPage(page + 1)}>
            <Icon path={ICON.chevronRight} size={14} strokeWidth={2.4} />
          </button>
          <span className="visually-hidden" aria-live="polite">
            {fill(t.pageOf, { a: page, b: pages })}
          </span>
        </nav>
      ) : (
        <span />
      )}
      <SelectBox
        className={styles.rows}
        label={t.rowsLabel}
        text={fill(t.rows, { n: rows })}
        value={String(rows)}
        options={choices.map((n) => ({ value: String(n), label: String(n) }))}
        onChange={(v) => onRows(Number(v))}
      />
    </div>
  );
}
