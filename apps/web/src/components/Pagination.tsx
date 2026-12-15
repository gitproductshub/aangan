'use client';

import { fill } from '../i18n/config';
import { Icon, ICON } from './icons';
import { pageItems } from './pages';
import styles from './Pagination.module.css';
import { useMessages } from './PreferencesProvider';

export function Pagination({ page, total, onChange }: { page: number; total: number; onChange: (page: number) => void }) {
  const t = useMessages().pagination;
  if (total <= 1) return null;
  return (
    <nav aria-label={t.label} className={styles.nav}>
      <button type="button" className={styles.step} aria-label={t.prev} disabled={page <= 1} onClick={() => onChange(page - 1)}>
        <Icon path={ICON.chevronLeft} />
        <span className={styles.stepLabel}>{t.prev}</span>
      </button>
      <div className={styles.pages}>
        {pageItems(page, total).map((item, i) =>
          item === 'gap' ? (
            <span key={`gap-${i}`} className={styles.gap} aria-hidden="true">
              …
            </span>
          ) : (
            <button
              key={item}
              type="button"
              className={[styles.page, total > 5 && Math.abs(item - page) === 1 && item !== 1 && item !== total && styles.near]
                .filter(Boolean)
                .join(' ')}
              aria-current={item === page ? 'page' : undefined}
              aria-label={`${t.page} ${item}`}
              onClick={() => onChange(item)}
            >
              {item}
            </button>
          ),
        )}
      </div>
      <button type="button" className={styles.step} aria-label={t.next} disabled={page >= total} onClick={() => onChange(page + 1)}>
        <span className={styles.stepLabel}>{t.next}</span>
        <Icon path={ICON.chevronRight} />
      </button>
      <span className="visually-hidden" aria-live="polite">
        {fill(t.pageOf, { a: page, b: total })}
      </span>
    </nav>
  );
}
