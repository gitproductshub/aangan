'use client';

import { REFUSALS } from '@aangan/validation';
import { useState } from 'react';
import { OptionGroup } from '../../../components/OptionGroup';
import { usePreferences } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { dateText } from '../../../lib/date';
import styles from './Checks.module.css';
import type { DoubleLine } from './check-types';
import { fullPrice, nameOf } from './listing-types';
import { Mark } from './ListingsScreen';
import { ReasonDialog } from './ReasonDialog';

/** "This property is on Aangan already." */
const TWICE = 5;

/** It is the same property: which of the two stays, and whether the photos and hearts of the other one go along. */
export function SameDialog({ double, onClose, onDone }: { double: DoubleLine; onClose: () => void; onDone: (text: string) => void }) {
  const { messages, locale } = usePreferences();
  const t = messages.checks;
  const [what, setWhat] = useState<'join' | 'take'>(double.join ? 'join' : 'take');
  const [stays, setStays] = useState<string | null>(null);
  const [first, second] = double.pair;
  const other = stays === first.id ? second.id : first.id;
  return (
    <ReasonDialog
      title={t.sameAsk}
      sub={what === 'join' ? t.joinSub : t.takeSub}
      button={what === 'join' ? t.join : t.take}
      danger={what === 'take'}
      blocked={stays === null}
      ready={REFUSALS[TWICE] ? [REFUSALS[TWICE][locale]] : []}
      send={(reason) => api(`/admin/checks/doubles/${double.id}/${what === 'join' ? 'join' : 'remove'}`, { method: 'POST', body: { listingId: what === 'join' ? stays : other, reason } })}
      onClose={onClose}
      onDone={() => onDone(t.done[what])}
    >
      {double.join ? <OptionGroup label={t.what} options={(['join', 'take'] as const).map((value) => ({ value, label: t[value] }))} value={what} onChange={setWhat} /> : null}
      <div role="radiogroup" aria-label={t.sameAsk} className={styles.which}>
        {double.pair.map((l, i) => (
          <button key={l.id} type="button" role="radio" aria-checked={stays === l.id} onClick={() => setStays(l.id)}>
            <span className={styles.photo}>
              <Mark listing={l} size={24} />
            </span>
            <span className={styles.text}>
              <b>{nameOf(l, messages, locale)}</b>
              <span>{`${fullPrice(l, messages)} · ${l.owner.fullName}`}</span>
              <span>{[i === 0 ? t.older : t.newer, l.sentAt ? fill(t.sent, { d: dateText(l.sentAt) }) : ''].filter(Boolean).join(' · ')}</span>
            </span>
          </button>
        ))}
      </div>
    </ReasonDialog>
  );
}
