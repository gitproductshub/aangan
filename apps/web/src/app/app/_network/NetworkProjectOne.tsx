'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useState } from 'react';
import { Button } from '../../../components/Button';
import { Badge } from '../../../components/Chip';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { initials } from '../../../lib/panel-nav';
import { endUnfinished } from '../../../lib/unfinished';
import { useRefresh } from '../_admin/useRefresh';
import agreement from '../_agreement/Agreement.module.css';
import { type Ticks, unitCount } from '../_agreement/agreement-types';
import { useKindOff } from '../_agreement/KindOff';
import { SureCard } from '../_agreement/SureCard';
import { TermList } from '../_agreement/TermList';
import enquiry from '../_enquiry/Enquiry.module.css';
import { ProjectView } from '../_projects/ProjectView';
import property from '../_property/Property.module.css';
import sale from '../_sales/Sales.module.css';
import type { NetworkProjectPage } from '../_sales/sales-types';

/** One project that a builder (V4-2; Phase 6.7) or a developer (Phase 8.5) offers to every broker: what everybody may see, the terms that are fixed, and one button. The company says yes after it. */
export function NetworkProjectOne({ id }: { id: string }) {
  const { messages } = usePreferences();
  const { network: t, agreement: words, sales } = messages;
  const router = useRouter();
  const toast = useToast();
  const [n, setLine] = useState<NetworkProjectPage | null>(null);
  const [failed, setFailed] = useState(false);
  const [sure, setSure] = useState(false);
  const off = useKindOff('PROJECT');
  const load = useCallback(async () => {
    const res = await api<NetworkProjectPage>(`/network/projects/${id}`);
    // Not there any more, or a demo: the list says so.
    if (!res.ok && res.status !== 0 && res.status < 500) return router.replace('/app/network');
    setFailed(!res.ok);
    if (res.ok) setLine(res.data);
  }, [id, router]);
  useRefresh(load);
  if (!n) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={4} label={messages.common.loading} />;
  /** Of some units only: the last one is booked or sold. */
  const none = n.units === 0;
  const send = async (ticks: Ticks): Promise<string | null> => {
    const res = await api<{ id: string }>(`/network/projects/${id}/interested`, { method: 'POST', body: { offerId: n.id, ticks } });
    if (!res.ok) {
      void load();
      return res.error.code ?? 'FAIL';
    }
    toast(sales.find.sent);
    await endUnfinished();
    router.replace(`/app/agreements/${res.data.id}`);
    return null;
  };
  return (
    <div className={`${agreement.page} ${sale.swap}`}>
      <div className={agreement.second}>
        <section className={`${property.card} ${property.part}`} aria-label={n.page.name ?? words.share.glimpse}>
          <div className={enquiry.person}>
            <span className={enquiry.face} aria-hidden="true">
              {initials(n.from)}
            </span>
            <div>
              <h2 className={enquiry.name}>{n.page.name}</h2>
              <p className={enquiry.role}>
                {n.page.type ? words.share.developer : words.share.builder}: {n.from}
              </p>
            </div>
          </div>
        </section>
        <section className={`${property.card} ${property.part}`} aria-label={t.terms}>
          <div className={agreement.top}>
            <h3 className={property.partTitle}>{t.terms}</h3>
            {n.agreement ? <Badge tone={n.agreement.active ? 'ok' : 'warn'}>{n.agreement.active ? t.has : t.asked}</Badge> : null}
          </div>
          <p className={property.nowText}>{n.units === null ? words.share.whole : unitCount(n.units, words, n.page.kinds)}</p>
          <TermList terms={n.terms} kind="PROJECT" />
          {n.agreement ? null : <p className={property.nowText}>{none ? sales.find.sold : off ? words.offNow[0] : fill(sales.find.how, { n: n.from })}</p>}
          <div className={property.acts}>
            {n.agreement ? (
              <Link href={`/app/agreements/${n.agreement.id}`} className={`${property.act} ${property.first}`}>
                {t.toAgreement}
              </Link>
            ) : (
              <Button fullWidth disabled={none || off} onClick={() => setSure(true)}>
                {t.interested}
              </Button>
            )}
          </div>
        </section>
      </div>
      <div className={agreement.first}>
        <ProjectView project={n.page} side={null} narrow />
      </div>
      {sure ? <SureCard title={t.sure} sub={n.from} terms={n.terms} kind="PROJECT" boxes={[words.sure.agree, words.sure.noMoney]} button={t.sureYes} send={send} onClose={() => setSure(false)} /> : null}
    </div>
  );
}
