'use client';

import Link from 'next/link';
import { useCallback, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '../../../components/Button';
import { Badge } from '../../../components/Chip';
import { EmptyState } from '../../../components/EmptyState';
import { Icon, ICON } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { isHouse } from '../../../lib/house';
import { dateText } from '../../../lib/date';
import { initials } from '../../../lib/panel-nav';
import agreement from '../_agreement/Agreement.module.css';
import { aboutOf, companyWord, dateLine, ofBrokers, STATE_TONE, unitsOf } from '../_agreement/agreement-types';
import { AgreementSheet } from '../_agreement/AgreementSheet';
import { Story } from '../_agreement/Story';
import { AanganLine } from '../_agreement/SureCard';
import { TermList } from '../_agreement/TermList';
import enquiry from '../_enquiry/Enquiry.module.css';
import find from '../_find/Find.module.css';
import help from '../_help/Help.module.css';
import { AboutPicture } from '../_agreement/AboutPicture';
import property from '../_property/Property.module.css';
import { DealList } from '../_sales/DealParts';
import { sizeText } from '../_property/property-types';
import { Fact } from './InfoCard';
import members from './Members.module.css';
import { RoleAndCity } from './MemberRows';
import type { RecordFull, RecordPerson } from './record-types';
import styles from './Records.module.css';
import { useRefresh } from './useRefresh';

/** One record for Super Admin: who, which property, all terms, what happened. Nothing here can be changed. */
export function RecordScreen({ id }: { id: string }) {
  const { messages, locale } = usePreferences();
  const t = messages.records;
  const a = messages.agreement;
  const [record, setRecord] = useState<RecordFull | null>(null);
  const [failed, setFailed] = useState<'gone' | 'load' | null>(null);
  const load = useCallback(async () => {
    const res = await api<RecordFull>(`/admin/agreements/${id}`);
    setFailed(res.ok ? null : res.status === 404 || res.status === 400 ? 'gone' : 'load');
    if (res.ok) setRecord(res.data);
  }, [id]);
  useRefresh(load);
  if (failed === 'gone')
    return (
      <EmptyState
        title={a.gone}
        sub={t.goneSub}
        action={
          <Link href="/app/agreements" className={find.goFind}>
            {t.title}
          </Link>
        }
      />
    );
  if (!record) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={4} label={messages.common.loading} />;

  const { from, to, project } = record;
  /** What it is about, as it is now. */
  const thing = record.listing ?? project;
  const helped = record.kind === 'FOR_OWNER';
  const wish = record.kind === 'NEED';
  const work = record.kind === 'WORK';
  const [first, second] = work ? [companyWord(record, a), a.work.vendor] : project ? [companyWord(record, a), a.broker] : wish ? [a.need.gave, a.need.got] : ofBrokers(record.kind) ? [t.gave, t.got] : helped ? [t.helper, a.owner] : [a.owner, a.broker];
  return (
    <div className={agreement.page}>
      <div className={agreement.first}>
        <section className={`${property.card} ${property.part}`} aria-label={record.number}>
          <div className={agreement.top}>
            <span className={styles.marks}>
              <Badge tone={STATE_TONE[record.state]}>{a.states[record.state]}</Badge>
              {record.test ? <Badge tone="warn">{messages.switchPanel.tag}</Badge> : null}
            </span>
            <span>{record.number}</span>
          </div>
          <h2 className={agreement.title}>{fill(record.kind === 'NETWORK' ? messages.network.line : work ? a.work.line : project ? (record.offered ? a.share.lineAll : a.share.line) : wish ? a.need.line : helped ? t.lineHelp : t.line, { a: from.fullName, b: to.fullName })}</h2>
          <p className={property.nowText}>{dateLine(record, a)}</p>
        </section>
        <div className={styles.people}>
          <Person who={from} label={first} test={record.test} />
          <Person who={to} label={second} test={record.test} />
        </div>
        <section className={`${property.card} ${property.part} ${styles.property}`} aria-label={project ? a.share.glimpse : wish ? a.need.glimpse : a.glimpse}>
          <div className={enquiry.person}>
            <span className={enquiry.shot}>
              <AboutPicture agreement={record} />
            </span>
            <span className={agreement.glimpseText}>
              <b>{aboutOf(record, messages, locale).what}</b>
              <span className={enquiry.price}>{aboutOf(record, messages, locale).price}</span>
              {record.property.project && !work ? <span className={agreement.small}>{unitsOf(record.property.project.units, a, record.property.project.kinds)}</span> : null}
              {record.property.size ? <span className={agreement.small}>{sizeText(record.property.size, record.property.unit, messages.property)}</span> : null}
            </span>
          </div>
          {thing?.address ? (
            <dl>
              <Fact label={t.address}>{thing.address}</Fact>
            </dl>
          ) : null}
          {thing?.deletedAt ? <p className={styles.note}>{fill(project ? a.share.deleted : t.deleted, { d: dateText(thing.deletedAt) })}</p> : null}
          {thing?.there ? (
            <Link href={`/app/${project ? 'projects' : 'listings'}/${thing.id}`} prefetch={false} className={property.act}>
              {project ? a.share.openIt : t.open}
              <Icon path={ICON.chevronRight} size={18} strokeWidth={2.2} />
            </Link>
          ) : null}
        </section>
      </div>
      <div className={agreement.second}>
        {record.versions.map((v) =>
          v.terms ? (
            <section key={v.no} className={`${property.card} ${property.part}`}>
              <h3 className={property.partTitle}>{v.no === record.agreedNo ? t.agreed : fill(t.asked, { n: v.no, d: dateText(v.at) })}</h3>
              <TermList terms={v.terms} kind={record.kind} />
            </section>
          ) : null,
        )}
        {record.deals.length > 0 ? (
          <section className={`${property.card} ${property.part}`} aria-label={messages.sales.here}>
            <h3 className={property.partTitle}>{messages.sales.here}</h3>
            <DealList deals={record.deals} developer={record.property.project?.developer} />
          </section>
        ) : null}
        <AanganLine text={record.line[locale]} />
        <Story agreement={record} me={record.me} />
        <Button fullWidth variant="secondary" onClick={() => window.print()}>
          {a.print}
        </Button>
      </div>
      {/* The same record beside the app: the only thing a printer gets (Help.module.css). */}
      {typeof document === 'undefined'
        ? null
        : createPortal(
            <div className={help.printed}>
              <AgreementSheet agreement={record} helper={t.helper} />
            </div>,
            document.body,
          )}
    </div>
  );
}

/** One side in full. A tap opens the member; a test account has no page there. */
function Person({ who, label, test }: { who: RecordPerson; label: string; test: boolean }) {
  const { messages } = usePreferences();
  const inside = (
    <>
      <div className={enquiry.person}>
        <span className={enquiry.face} aria-hidden="true">
          {initials(who.fullName)}
        </span>
        <div>
          <p className={enquiry.role}>{label}</p>
          <h3 className={enquiry.name}>{who.fullName}</h3>
        </div>
      </div>
      <span className={styles.job}>
        <RoleAndCity role={who.role} city={who.city} />
      </span>
      <dl className={members.facts}>
        {who.phone ? <Fact label={messages.admin.phone}>{who.phone}</Fact> : null}
        {test || isHouse(who.id) ? null : <Fact label={messages.admin.email}>{who.email}</Fact>}
      </dl>
      {who.closed ? <Badge tone="off">{messages.records.closed}</Badge> : null}
    </>
  );
  return (
    <section className={`${property.card} ${property.part}`} aria-label={label}>
      {test || isHouse(who.id) ? (
        inside
      ) : (
        <Link href={`/app/members/${who.id}`} prefetch={false} className={styles.person}>
          {inside}
        </Link>
      )}
    </section>
  );
}
