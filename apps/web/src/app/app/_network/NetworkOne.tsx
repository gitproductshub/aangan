'use client';

import { NETWORK_MOST } from '@aangan/validation';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useState } from 'react';
import { Badge } from '../../../components/Chip';
import { Button } from '../../../components/Button';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { PropertyTile } from '../../../components/property/PropertyTile';
import { SkeletonList } from '../../../components/Skeleton';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { initials } from '../../../lib/panel-nav';
import { endUnfinished } from '../../../lib/unfinished';
import { useRefresh } from '../_admin/useRefresh';
import agreement from '../_agreement/Agreement.module.css';
import type { Ticks } from '../_agreement/agreement-types';
import { useKindOff } from '../_agreement/KindOff';
import { SureCard } from '../_agreement/SureCard';
import { TermList } from '../_agreement/TermList';
import enquiry from '../_enquiry/Enquiry.module.css';
import property from '../_property/Property.module.css';
import { isTaken, type NetworkLine, standOf } from './network-types';

/** One property of the network before he has it (V3-9, V4-4): what everybody may see, the fixed terms, and one button. */
export function NetworkOne({ id }: { id: string }) {
  const { messages } = usePreferences();
  const { network: t, agreement: words } = messages;
  const router = useRouter();
  const toast = useToast();
  const [n, setLine] = useState<NetworkLine | null>(null);
  const [failed, setFailed] = useState(false);
  const [sure, setSure] = useState(false);
  const off = useKindOff('NETWORK');
  const load = useCallback(async () => {
    const res = await api<NetworkLine>(`/network/${id}`);
    // Not there any more, or a demo: the list says so.
    if (!res.ok && res.status !== 0 && res.status < 500) return router.replace('/app/network');
    setFailed(!res.ok);
    if (res.ok) setLine(res.data);
  }, [id, router]);
  useRefresh(load);
  if (!n) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={4} label={messages.common.loading} />;

  const [tone, stand] = standOf(n, t);
  const full = isTaken(n) && !n.agreement && !n.mine;
  const send = async (ticks: Ticks): Promise<string | null> => {
    const res = await api<{ id: string; active: boolean }>(`/network/${id}/interested`, { method: 'POST', body: { offerId: n.id, ticks } });
    if (!res.ok) {
      void load();
      return res.error.code ?? 'FAIL';
    }
    toast(res.data.active ? t.done.active : t.done.asked);
    await endUnfinished();
    router.replace(`/app/agreements/${res.data.id}`);
    return null;
  };
  return (
    <div className={agreement.page}>
      <div className={agreement.first}>
        <PropertyTile line={n.property} eager state={<Badge tone={tone}>{stand}</Badge>} />
        <p className={enquiry.quiet}>{n.mine ? words.b2b.hidden : words.b2b.opens}</p>
      </div>
      <div className={agreement.second}>
        <section className={`${property.card} ${property.part}`} aria-label={t.from}>
          <div className={enquiry.person}>
            <span className={enquiry.face} aria-hidden="true">
              {initials(n.from)}
            </span>
            <div>
              <p className={enquiry.role}>{t.from}</p>
              <h2 className={enquiry.name}>{n.from}</h2>
            </div>
          </div>
        </section>
        <section className={`${property.card} ${property.part}`}>
          <h3 className={property.partTitle}>{t.terms}</h3>
          <TermList terms={n.terms} kind="NETWORK" />
          {n.mine || n.agreement ? null : <p className={property.nowText}>{full ? t.full : off ? words.offNow[0] : fill(t.how[n.access], { n: n.from, k: Math.max(0, NETWORK_MOST - n.taken) })}</p>}
          <div className={property.acts}>
            {n.mine || n.agreement ? (
              <Link href={n.agreement ? `/app/agreements/${n.agreement.id}` : `/app/listings/${id}`} className={`${property.act} ${property.first}`}>
                {n.agreement ? t.toAgreement : words.openMine}
              </Link>
            ) : (
              <Button fullWidth disabled={full || off} onClick={() => setSure(true)}>
                {t.interested}
              </Button>
            )}
          </div>
        </section>
      </div>
      {sure ? <SureCard title={t.sure} sub={n.from} terms={n.terms} kind="NETWORK" boxes={[words.sure.agree, words.sure.noMoney]} button={t.sureYes} send={send} onClose={() => setSure(false)} /> : null}
    </div>
  );
}
