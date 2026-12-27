'use client';

import type { ReactNode } from 'react';
import { Badge } from '../../../components/Chip';
import { usePreferences } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { dateText } from '../../../lib/date';
import { REFRESH_EVENT } from '../../../lib/live';
import styles from '../_agreement/Agreement.module.css';
import { agreementWrong } from '../_agreement/agreement-types';
import { AskCard } from '../_property/AskCard';
import property from '../_property/Property.module.css';
import own from './Sales.module.css';
import { amountText, type Deal, dealFee, dealState } from './sales-types';

/** What each side wrote down about the commission of one unit (V3-8). */
function DealMarks({ deal: d }: { deal: Deal }) {
  const t = usePreferences().messages.sales;
  return (
    <dl className={styles.marks}>
      {[
        [t.paidBy, d.paidAt] as const,
        [t.gotBy, d.gotAt] as const,
      ].map(([label, at]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd data-done={at !== null}>
            <b>{at ? dateText(at) : t.notYet}</b>
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** One line for each unit that was sold: the date and what was agreed, the commission, and how it stands. `act`: what can be written down. */
export function DealList<T extends Deal>({ deals, act }: { deals: T[]; act?: (deal: T) => ReactNode }) {
  const { agreement, sales: t } = usePreferences().messages;
  return (
    <ul className={own.deals}>
      {deals.map((d) => {
        const { tone, text } = dealState(d, t);
        return (
          <li key={d.id}>
            <div className={own.dealTop}>
              <span>
                <b>
                  {t.unit} {d.unit}
                </b>
                <small>{[dateText(d.soldAt), dealFee(d, agreement)].join('  ·  ')}</small>
              </span>
              <span>
                <b>{amountText(d, t)}</b>
                <Badge tone={tone}>{text}</Badge>
              </span>
            </div>
            {d.undoneAt ? <p className={property.nowText}>{fill(t.undone, { d: dateText(d.undoneAt) })}</p> : <DealMarks deal={d} />}
            {act?.(d)}
          </li>
        );
      })}
    </ul>
  );
}

/** "Commission paid" of the builder, "Commission came" of the broker: asked once, written down for good. No money goes through Aangan. */
export function MarkDeal({ path, paid, other, onDone, onClose }: { path: string; /** The builder writes that it is paid; else the broker that it came. */ paid: boolean; other: string; onDone: () => void; onClose: () => void }) {
  const { agreement, sales: t } = usePreferences().messages;
  const toast = useToast();
  const [title, sub] = paid ? t.paidAsk : t.gotAsk;
  return (
    <AskCard
      title={title ?? ''}
      sub={fill(sub ?? '', { n: other })}
      button={paid ? t.paid : t.got}
      yes={async () => {
        const res = await api(path, { method: 'POST', body: {} });
        if (!res.ok) return agreementWrong(res.error.code, agreement.wrong);
        toast(t.marked);
        // The list, and the sums over it.
        window.dispatchEvent(new Event(REFRESH_EVENT));
        onDone();
        return null;
      }}
      onClose={onClose}
    />
  );
}
