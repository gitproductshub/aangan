'use client';

import { useState } from 'react';
import { ListFooter } from '../../../components/ListFooter';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { dateText, timeText } from '../../../lib/date';
import { actionText, detailLines } from './audit-text';
import type { AuditRow } from './control-types';
import { Nothing } from './ControlTable';
import { CLOCK } from './MembersTop';
import styles from './Payment.module.css';
import { FIRST, type Place, useList } from './useList';

/** "Record of changes" of the payment settings: when, what, who. Every line is also in "Who changed what", where it can be put back. */
export function PaymentRecord() {
  const { messages, locale } = usePreferences();
  const t = messages.paySet;
  const [place, setPlace] = useState<Place>(FIRST);
  const list = useList<AuditRow>('/admin/audit?group=payments', place, setPlace);
  if (!list.items) return list.failed ? <LoadFailed onRetry={() => void list.load()} /> : <SkeletonList rows={4} label={messages.common.loading} />;
  if (list.items.length === 0) {
    return (
      <div className={styles.tableCard}>
        <Nothing icon={CLOCK} title={t.recordNone} sub={t.recordNoneSub} />
      </div>
    );
  }
  return (
    <div className={styles.tableCard}>
      <table className={styles.table}>
        <thead>
          <tr>
            {[t.when, t.change, t.who].map((label) => (
              <th key={label} scope="col">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {list.items.map((row) => (
            <tr key={row.id}>
              <td data-label={t.when}>
                <span>
                  {dateText(row.at)}, {timeText(row.at)}
                </span>
              </td>
              <td data-label={t.change}>
                <div>
                  <b>{actionText(messages, row.action)}</b>
                  {detailLines(messages, row, locale).map((line) => (
                    <p key={line}>{line}</p>
                  ))}
                </div>
              </td>
              <td data-label={t.who}>
                <span>{row.by?.fullName ?? messages.activity.self}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <ListFooter {...list.pager} />
    </div>
  );
}
