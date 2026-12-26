'use client';

import { useState } from 'react';
import { usePreferences } from '../../../components/PreferencesProvider';
import { dateText } from '../../../lib/date';
import { TICK } from '../_admin/ControlTable';
import { AskCard } from '../_property/AskCard';
import property from '../_property/Property.module.css';
import { Act } from '../_property/PropertyView';
import styles from './Agreement.module.css';
import { type AgreementRecord, type Mark, MARKS } from './agreement-types';

/** "Deal done" and "Commission settled" of two brokers (V3-8): each side writes it down once, for good. Never a payment. */
export function Marks({ agreement: a, onMark }: { agreement: AgreementRecord; /** Gives the error line, or null when it is written down. */ onMark: (what: Mark) => Promise<string | null> }) {
  const t = usePreferences().messages.agreement;
  const m = t.b2b.marks;
  const [asking, setAsking] = useState(false);
  const at = (what: Mark, mine: boolean) => a.acts.find((e) => e.what === what && e.mine === mine)?.at;
  const next = MARKS.find((what) => !at(what, true));
  return (
    <section className={`${property.card} ${property.part}`} aria-label={m.title}>
      <h3 className={property.partTitle}>{m.title}</h3>
      <p className={property.nowText}>{m.sub}</p>
      <dl className={styles.marks}>
        {MARKS.map((what) => (
          <div key={what}>
            <dt>{t.acts[what]}</dt>
            {[true, false].map((mine) => {
              const when = at(what, mine);
              return (
                <dd key={String(mine)} data-done={when !== undefined}>
                  <span>{mine ? t.you : a.other}</span>
                  <b>{when ? dateText(when) : m.notYet}</b>
                </dd>
              );
            })}
          </div>
        ))}
      </dl>
      {next ? (
        <div className={property.acts}>
          <Act icon={TICK} text={m.act[next]} first onClick={() => setAsking(true)} />
        </div>
      ) : null}
      {asking && next ? <AskCard title={m.ask[next]} sub={m.askSub} button={m.act[next]} yes={async () => {
        const wrong = await onMark(next);
        if (wrong === null) setAsking(false);
        return wrong;
      }} onClose={() => setAsking(false)} /> : null}
    </section>
  );
}
