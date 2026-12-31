'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Badge } from '../../../components/Chip';
import { EmptyState } from '../../../components/EmptyState';
import { Icon, ICON } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { dateText } from '../../../lib/date';
import { REFRESH_EVENT } from '../../../lib/live';
import { ADD_ICON, initials, SECTION_ICON } from '../../../lib/panel-nav';
import { useRefresh } from '../_admin/useRefresh';
import { PhoneLinks } from '../_enquiry/ContactLinks';
import enquiry from '../_enquiry/Enquiry.module.css';
import { HowFar } from '../_enquiry/EnquiryPage';
import { VisitCard } from '../_enquiry/VisitCard';
import find from '../_find/Find.module.css';
import { onlyLooks, useMember } from '../member-context';
import { WaitsCard } from '../_plan/WaitsCard';
import { UNIT_TONE } from '../_projects/unit-types';
import property from '../_property/Property.module.css';
import { Act } from '../_property/PropertyView';
import { FORM_ICON } from '../_property/property-types';
import { BookUnit, GiveCard } from './LeadCards';
import type { LeadFull } from './lead-types';
import styles from './Leads.module.css';

/** One customer of the company (P2 "Lead aur sales"; Phase 6.5): call, who looks after them, the visit, the unit, how far, and a note of the team. */
export function LeadPage({ id, plan = false }: { id: string; /** "Site visit" of the Plus: straight to the day. */ plan?: boolean }) {
  const { messages } = usePreferences();
  const { lead: t, enquiry: e, projects } = messages;
  const member = useMember();
  /** One account (Phase 7.3): nobody to give a customer to. */
  const alone = member.role === 'DEVELOPER';
  const sales = alone || onlyLooks(member);
  const toast = useToast();
  const [lead, setLead] = useState<LeadFull | null>(null);
  const [failed, setFailed] = useState<'gone' | 'load' | null>(null);
  const [open, setOpen] = useState<'give' | 'unit' | null>(null);
  const load = useCallback(async () => {
    const res = await api<LeadFull>(`/builder/leads/${id}`);
    setFailed(res.ok ? null : res.status === 404 || res.status === 400 ? 'gone' : 'load');
    if (res.ok) setLead(res.data);
  }, [id]);
  useRefresh(load);
  const fresh = lead?.fresh ?? false;
  useEffect(() => {
    // Read now: the number at the menu goes down on every screen that is open.
    if (fresh) void api(`/builder/leads/${id}/opened`, { method: 'POST', body: {} }).then((res) => res.ok && window.dispatchEvent(new Event(REFRESH_EVENT)));
  }, [fresh, id]);

  if (failed === 'gone')
    return (
      <EmptyState
        title={t.gone}
        sub={sales && !alone ? t.goneSales : t.goneSub}
        action={
          <Link href="/app/enquiries" className={find.goFind}>
            {messages.panel.title.enquiries}
          </Link>
        }
      />
    );
  if (!lead) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={4} label={messages.common.loading} />;
  const { name, project, source, to } = lead;
  const path = `/builder/leads/${id}`;
  // Called or written: that is what "Contacted" means, so nobody has to tap it.
  const contacted = lead.status === 'NEW' ? () => void api(`${path}/status`, { method: 'POST', body: { status: 'CONTACTED' } }).then(load) : undefined;
  const done = (text: string) => {
    setOpen(null);
    toast(text);
    void load();
  };
  return (
    <div className={enquiry.one}>
      <div className={enquiry.column}>
        {lead.waits ? (
          <WaitsCard at={lead.at} />
        ) : (
        <section className={`${property.card} ${property.part}`} aria-label={messages.book.customer}>
          <div className={enquiry.person}>
            <span className={enquiry.face} aria-hidden="true">
              {initials(name ?? '?')}
            </span>
            <div>
              <h2 className={enquiry.name}>{name ?? e.away}</h2>
              <p className={enquiry.role}>{fill(source === 'BROKER' ? messages.sales.leadSub : source === 'OWN' ? t.writtenOn : e.askedOn, { d: dateText(lead.at), n: lead.broker ?? '' })}</p>
            </div>
          </div>
          {lead.phone ? <PhoneLinks phone={lead.phone} words={project.name ? fill(t.toCustomer, { p: project.name }) : ''} onUse={contacted} /> : <p className={enquiry.quiet}>{name ? e.noPhone : e.away}</p>}
        </section>
        )}
        {sales ? null : (
          <section className={`${property.card} ${property.part}`} aria-label={t.with}>
            <h3 className={property.partTitle}>{t.with}</h3>
            <div className={styles.with}>
              <span className={styles.withMark} aria-hidden="true">
                {to ? initials(to.name) : <Icon path={SECTION_ICON.customers} size={20} />}
              </span>
              <p>
                <b>{to?.name ?? t.nobodyYet}</b>
                <span>{to ? t.withSub : t.nobodySub}</span>
              </p>
            </div>
            <div className={property.acts}>
              <Act icon={ADD_ICON.customer} text={to ? t.giveOther : t.give} first={!to} onClick={() => setOpen('give')} />
            </div>
          </section>
        )}
        {lead.waits ? null : <VisitCard
          enquiry={{ id, name, side: 'in', visit: lead.visit }}
          path={path}
          open={project.name !== null}
          words={source !== 'ASKED' ? { ...t.visit, titleIn: t.visitTitle } : { titleIn: t.visitTitle }}
          sure={source !== 'ASKED'}
          start={plan}
          onChanged={load}
        />}
      </div>
      <div className={enquiry.column}>
        {project.name ? (
          <Link href={`/app/projects/${project.id}`} className={`${property.card} ${enquiry.which}`}>
            <span className={styles.withMark} aria-hidden="true">
              <Icon path={SECTION_ICON.projects} size={22} strokeWidth={1.7} />
            </span>
            <span className={enquiry.lineText}>
              <b>{project.name}</b>
              <span className={enquiry.lineSub}>{t.project}</span>
            </span>
            <Icon path={ICON.chevronRight} size={18} className={enquiry.go} />
          </Link>
        ) : (
          <p className={`${property.card} ${property.part} ${enquiry.quiet}`}>{t.projectShut}</p>
        )}
        {lead.units.length > 0 || (!lead.waits && (alone || !sales) && project.name) ? (
          <section className={`${property.card} ${property.part}`} aria-label={t.units}>
            <h3 className={property.partTitle}>{t.units}</h3>
            {lead.units.length ? (
              <ul className={styles.unitLines}>
                {lead.units.map((u) => (
                  <li key={u.id}>
                    <b>{u.name}</b>
                    <Badge tone={UNIT_TONE[u.status]}>{projects.units.state[u.status]}</Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <p className={property.nowText}>{t.unitsNone}</p>
            )}
            {!lead.waits && (alone || !sales) && project.name ? (
              <div className={property.acts}>
                <Act icon={FORM_ICON.FLAT} text={t.bookUnit} onClick={() => setOpen('unit')} />
              </div>
            ) : null}
          </section>
        ) : null}
        {lead.waits ? null : <HowFar path={path} status={lead.status} note={lead.note} label={alone ? t.alone.note : t.note} sub={alone ? t.alone.noteSub : t.onlyTeam} onChanged={load} />}
        <p className={enquiry.quiet}>{e.outside}</p>
      </div>
      {open === 'give' ? <GiveCard lead={lead} onClose={() => setOpen(null)} onDone={() => done(t.given)} /> : null}
      {open === 'unit' ? <BookUnit lead={lead} onClose={() => setOpen(null)} onDone={() => done(t.unitBooked)} /> : null}
    </div>
  );
}
