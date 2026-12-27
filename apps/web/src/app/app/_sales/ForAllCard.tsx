'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { dateText } from '../../../lib/date';
import { STOP } from '../_admin/MembersTop';
import { agreementWrong, feeText, unitsOf } from '../_agreement/agreement-types';
import { useMember } from '../member-context';
import { AskCard } from '../_property/AskCard';
import property from '../_property/Property.module.css';
import { Act } from '../_property/PropertyView';
import styles from './Sales.module.css';
import type { ProjectOffer } from './sales-types';

/** On the page of a project (V4-2 "Sab brokers ko diya project"; Phase 6.7): into the Broker Network, or how it stands there. */
export function ForAllCard({ id, offer, onChange }: { id: string; offer: ProjectOffer | null; onChange: () => void }) {
  const { agreement, network, sales } = usePreferences().messages;
  const t = sales.all;
  const toast = useToast();
  const demo = useMember().status === 'DEMO';
  const [asking, setAsking] = useState(false);
  const out = async (): Promise<string | null> => {
    const res = await api(`/builder/projects/${id}/open/out`, { method: 'POST', body: {} });
    onChange();
    if (!res.ok) return agreementWrong(res.error.code, agreement.wrong);
    toast(network.done.out);
    setAsking(false);
    return null;
  };
  return (
    <section className={`${property.card} ${property.part}`} aria-label={t.title}>
      <h3 className={property.partTitle}>{t.title}</h3>
      {offer ? (
        <>
          <p className={property.nowText}>{fill(t.on, { d: dateText(offer.since) })}</p>
          <p className={styles.on}>{[feeText(offer.terms, 'PROJECT', agreement), fill(agreement.daysOf, { n: offer.terms.days })].join('  ·  ')}</p>
          <p className={property.nowText}>{unitsOf(offer.units, agreement)}</p>
        </>
      ) : (
        <p className={property.nowText}>{demo ? t.demo : t.off}</p>
      )}
      {offer ? (
        <div className={property.acts}>
          <Act icon={STOP} text={t.out} red onClick={() => setAsking(true)} />
        </div>
      ) : demo ? null : (
        <div className={property.acts}>
          <Link href={`/app/projects/${id}/open`} className={`${property.act} ${property.first}`}>
            {t.put}
            <Icon path={ICON.chevronRight} size={18} strokeWidth={2.2} />
          </Link>
        </div>
      )}
      {asking ? <AskCard title={t.outAsk[0] ?? ''} sub={t.outAsk[1] ?? ''} button={t.out} yes={out} onClose={() => setAsking(false)} /> : null}
    </section>
  );
}
