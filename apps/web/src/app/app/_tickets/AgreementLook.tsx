'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Badge } from '../../../components/Chip';
import { EmptyState } from '../../../components/EmptyState';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { dateText } from '../../../lib/date';
import { initials } from '../../../lib/panel-nav';
import type { AccountRole } from '../../../lib/panel-nav';
import { RoleAndCity } from '../_admin/MemberRows';
import records from '../_admin/Records.module.css';
import agreement from '../_agreement/Agreement.module.css';
import { aboutOf, type AgreementRecord, companyWord, dateLine, ofBrokers, STATE_TONE } from '../_agreement/agreement-types';
import { Story } from '../_agreement/Story';
import { AanganLine } from '../_agreement/SureCard';
import { TermList } from '../_agreement/TermList';
import enquiry from '../_enquiry/Enquiry.module.css';
import find from '../_find/Find.module.css';
import property from '../_property/Property.module.css';

interface Side {
  name: string;
  role: AccountRole;
  city: string | null;
}
/** Answer of POST /tickets/:id/agreements/:ask/open (apps/api/src/tickets/ticket-agreements.service.ts). */
interface Look extends Omit<AgreementRecord, 'property'> {
  /** Null: private, or what a customer looks for. */
  property: AgreementRecord['property'] | null;
  from: Side;
  to: Side;
}

/** The record of an agreement for staff in a dispute (V4-6; Phase 9.11): who, the terms, what happened. No number, no address, nothing to change; each look is written down, so it is read once. */
export function AgreementLook({ id, ask }: { id: string; ask: string }) {
  const { messages, locale } = usePreferences();
  const { agreement: a, records: r, ticketAgreement: t } = messages;
  const [look, setLook] = useState<Look | null>(null);
  const [failed, setFailed] = useState<'gone' | 'load' | null>(null);
  const load = useCallback(async () => {
    const res = await api<Look>(`/tickets/${id}/agreements/${ask}/open`, { method: 'POST', body: {} });
    setFailed(res.ok ? null : res.status === 404 || res.status === 400 ? 'gone' : 'load');
    if (res.ok) setLook(res.data);
  }, [id, ask]);
  const begun = useRef(false);
  useEffect(() => {
    if (begun.current) return;
    begun.current = true;
    void load();
  }, [load]);
  if (failed === 'gone')
    return (
      <EmptyState
        title={t.gone}
        sub={t.goneSub}
        action={
          <Link href={`/app/tickets/${id}`} className={find.goFind}>
            {t.back}
          </Link>
        }
      />
    );
  if (!look) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={4} label={messages.common.loading} />;
  const { kind, from, to } = look;
  const about = look.property && { ...look, property: look.property };
  const [first, second] = kind === 'WORK' ? [companyOf(about, a), a.work.vendor] : kind === 'PROJECT' ? [companyOf(about, a), a.broker] : kind === 'NEED' ? [a.need.gave, a.need.got] : ofBrokers(kind) ? [r.gave, r.got] : kind === 'FOR_OWNER' ? [r.helper, a.owner] : [a.owner, a.broker];
  const what = about && aboutOf(about, messages, locale);
  return (
    <div className={agreement.page}>
      <div className={agreement.first}>
        <section className={`${property.card} ${property.part}`} aria-label={look.number}>
          <div className={agreement.top}>
            <Badge tone={STATE_TONE[look.state]}>{a.states[look.state]}</Badge>
            <span>{look.number}</span>
          </div>
          {what ? (
            <h2 className={agreement.title}>
              {what.what}
              {what.price ? <span className={enquiry.price}>{what.price}</span> : null}
            </h2>
          ) : (
            <p className={property.nowText}>{t.hidden}</p>
          )}
          <p className={property.nowText}>{dateLine({ ...look, property: NOTHING }, a)}</p>
        </section>
        <div className={records.people}>
          <Person who={from} label={first} />
          <Person who={to} label={second} />
        </div>
      </div>
      <div className={agreement.second}>
        {look.versions.map((v) =>
          v.terms ? (
            <section key={v.no} className={`${property.card} ${property.part}`}>
              <h3 className={property.partTitle}>{v.no === look.agreedNo ? r.agreed : fill(r.asked, { n: v.no, d: dateText(v.at) })}</h3>
              <TermList terms={v.terms} kind={kind} />
            </section>
          ) : null,
        )}
        <AanganLine text={look.line[locale]} />
        <Story agreement={{ ...look, property: NOTHING }} me={look.me} />
      </div>
    </div>
  );
}

const NOTHING: AgreementRecord['property'] = { purpose: 'SELL', form: null, type: null, city: null, area: null, bhk: null, size: null, unit: null, price: null, cover: null };
const companyOf = (about: Parameters<typeof companyWord>[0] | null, a: Parameters<typeof companyWord>[1]): string => companyWord(about ?? { property: NOTHING }, a);

function Person({ who, label }: { who: Side; label: string }) {
  return (
    <section className={`${property.card} ${property.part}`} aria-label={label}>
      <div className={enquiry.person}>
        <span className={enquiry.face} aria-hidden="true">
          {initials(who.name)}
        </span>
        <div>
          <p className={enquiry.role}>{label}</p>
          <h3 className={enquiry.name}>{who.name}</h3>
        </div>
      </div>
      <span className={records.job}>
        <RoleAndCity role={who.role} city={who.city} />
      </span>
    </section>
  );
}
