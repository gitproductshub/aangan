'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { EmptyState } from '../../../components/EmptyState';
import { Icon, ICON } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { dateText } from '../../../lib/date';
import { REFRESH_EVENT } from '../../../lib/live';
import { initials, SECTION_ICON } from '../../../lib/panel-nav';
import { useRefresh } from '../_admin/useRefresh';
import { PhoneLinks } from '../_enquiry/ContactLinks';
import enquiry from '../_enquiry/Enquiry.module.css';
import { HowFar } from '../_enquiry/EnquiryPage';
import find from '../_find/Find.module.css';
import leads from '../_leads/Leads.module.css';
import property from '../_property/Property.module.css';
import styles from './Partner.module.css';
import { detailsText, type PartnerFull } from './partner-types';

/** One investor, or one owner of land (P3 Investor; Phase 7.7): call, what they said, how far it is, and a note only for the developer. */
export function PartnerOne({ id }: { id: string }) {
  const { messages } = usePreferences();
  const { partner: t, enquiry: e } = messages;
  const path = `/developer/partners/${id}`;
  const [ask, setAsk] = useState<PartnerFull | null>(null);
  const [failed, setFailed] = useState<'gone' | 'load' | null>(null);
  const load = useCallback(async () => {
    const res = await api<PartnerFull>(path);
    setFailed(res.ok ? null : res.status === 404 || res.status === 400 ? 'gone' : 'load');
    if (res.ok) setAsk(res.data);
  }, [path]);
  useRefresh(load);
  const fresh = ask?.fresh ?? false;
  useEffect(() => {
    // Read now: the number at the menu goes down on every screen that is open.
    if (fresh) void api(`${path}/opened`, { method: 'POST', body: {} }).then((res) => res.ok && window.dispatchEvent(new Event(REFRESH_EVENT)));
  }, [fresh, path]);
  if (failed === 'gone')
    return (
      <EmptyState
        title={t.goneOne}
        action={
          <Link href="/app/enquiries" className={find.goFind}>
            {messages.panel.title.enquiries}
          </Link>
        }
      />
    );
  if (!ask) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={4} label={messages.common.loading} />;
  const { name, project, kind, details } = ask;
  const said = detailsText(details, messages);
  // Called or written: that is what "Contacted" means, so nobody has to tap it.
  const contacted = ask.status === 'NEW' ? () => void api(`${path}/status`, { method: 'POST', body: { status: 'CONTACTED' } }).then(load) : undefined;
  return (
    <div className={enquiry.one}>
      <div className={enquiry.column}>
        <section className={`${property.card} ${property.part}`} aria-label={t.person[kind]}>
          <div className={enquiry.person}>
            <span className={enquiry.face} aria-hidden="true">
              {initials(name ?? '?')}
            </span>
            <div>
              <h2 className={enquiry.name}>{name ?? e.away}</h2>
              <p className={enquiry.role}>{[messages.panel.role[ask.role], ask.city, fill(e.askedOn, { d: dateText(ask.at) })].filter(Boolean).join(' · ')}</p>
            </div>
          </div>
          {ask.phone ? <PhoneLinks phone={ask.phone} words={project?.name ? fill(messages.lead.toCustomer, { p: project.name }) : ''} onUse={contacted} /> : <p className={enquiry.quiet}>{name ? e.noPhone : e.away}</p>}
        </section>
        <section className={`${property.card} ${property.part}`} aria-label={t.mine[kind]}>
          <h3 className={property.partTitle}>{t.mine[kind]}</h3>
          {said ? (
            <p className={property.nowText}>
              <b>{said}</b>
            </p>
          ) : null}
          <p className={styles.words}>{details.words ?? t.noWords}</p>
        </section>
      </div>
      <div className={enquiry.column}>
        {project ? (
          <Link href={`/app/projects/${project.id}`} className={`${property.card} ${enquiry.which}`}>
            <span className={leads.withMark} aria-hidden="true">
              <Icon path={SECTION_ICON.projects} size={22} strokeWidth={1.7} />
            </span>
            <span className={enquiry.lineText}>
              <b>{project.name ?? messages.project.noName}</b>
              <span className={enquiry.lineSub}>{messages.locker.project}</span>
            </span>
            <Icon path={ICON.chevronRight} size={18} className={enquiry.go} />
          </Link>
        ) : null}
        <HowFar path={path} status={ask.status} note={ask.note} label={messages.lead.alone.note} sub={messages.lead.alone.noteSub} onChanged={load} />
        <p className={enquiry.quiet}>{t.care}</p>
      </div>
    </div>
  );
}
