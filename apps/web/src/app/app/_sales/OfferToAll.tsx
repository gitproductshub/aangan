'use client';

import { useRouter } from 'next/navigation';
import { type ReactNode, useState } from 'react';
import { Button } from '../../../components/Button';
import { OneLine } from '../../../components/OneLine';
import { usePreferences } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import { api } from '../../../lib/api';
import { endUnfinished, useUnfinished } from '../../../lib/unfinished';
import styles from '../_agreement/Agreement.module.css';
import type { Ticks } from '../_agreement/agreement-types';
import { KindOff, useKindOff } from '../_agreement/KindOff';
import { SureCard } from '../_agreement/SureCard';
import { type Draft, firstTerms, TermsForm, termsFrom } from '../_agreement/TermsForm';
import enquiry from '../_enquiry/Enquiry.module.css';
import property from '../_property/Property.module.css';

/** The terms for every broker, set once (V4-2), then the last look. */
export function OfferToAll({ id, price, which, unitIds }: { id: string; price: number | null; /** The project and the units, as a card. */ which: ReactNode; /** null = the whole project. */ unitIds: string[] | null }) {
  const { agreement: t, network, sales } = usePreferences().messages;
  const router = useRouter();
  const toast = useToast();
  const [draft, setDraft] = useState<Draft>(() => firstTerms('PROJECT', 'SELL', price));
  const [sure, setSure] = useState(false);
  const off = useKindOff('PROJECT');
  useUnfinished(!sure && !off, 'page');
  if (off) return <KindOff />;
  const terms = termsFrom(draft, 'PROJECT', 'SELL');
  const send = async (ticks: Ticks): Promise<string | null> => {
    const res = await api(`/builder/projects/${id}/open`, { method: 'POST', body: { unitIds, terms, ticks } });
    if (!res.ok) return res.error.code ?? 'FAIL';
    toast(network.done.in);
    await endUnfinished();
    router.replace(`/app/projects/${id}`);
    return null;
  };
  return (
    <div className={styles.form}>
      <div className={styles.first}>
        {which}
        <p className={enquiry.quiet}>{sales.all.hidden}</p>
      </div>
      <div className={styles.second}>
        <TermsForm kind="PROJECT" purpose="SELL" value={draft} onChange={setDraft} />
        <section className={`${property.card} ${styles.foot}`}>
          <p className={property.hint}>{network.form.fixed}</p>
          {terms ? null : (
            <OneLine className={property.leftLine} role="status">
              {draft.words.trim() && draft.fee !== null ? t.form.wordsWrong : t.share.missing}
            </OneLine>
          )}
          <Button fullWidth disabled={!terms} onClick={() => setSure(true)}>
            {t.form.next}
          </Button>
        </section>
      </div>
      {sure && terms ? <SureCard title={sales.all.sure} sub={sales.all.sureSub} terms={terms} kind="PROJECT" boxes={[t.sure.read, t.sure.money]} button={sales.all.put} send={send} onClose={() => setSure(false)} /> : null}
    </div>
  );
}
