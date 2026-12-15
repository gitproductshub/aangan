import type { ReactNode } from 'react';
import styles from './Table.module.css';

export interface TableColumn {
  key: string;
  label: string;
}

export interface TableRow {
  id: string;
  cells: Record<string, ReactNode>;
}

/** Simple data table. Long lists use <Pagination> below it (Common p4: pagination in every list and table). */
export function Table({ columns, rows, caption }: { columns: TableColumn[]; rows: TableRow[]; caption?: string }) {
  return (
    <div className={styles.wrap}>
      <table className={styles.table}>
        {caption ? <caption className={styles.caption}>{caption}</caption> : null}
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} scope="col">
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              {columns.map((c) => (
                <td key={c.key} data-l={c.label}>
                  {row.cells[c.key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
