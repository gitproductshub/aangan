'use client';

import Link from 'next/link';
import { type ReactNode, useCallback, useState } from 'react';
import { Badge } from '../../../components/Chip';
import { EmptyState } from '../../../components/EmptyState';
import { Icon, ICON } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { fill } from '../../../i18n/config';
import { ago } from '../../../lib/ago';
import { api } from '../../../lib/api';
import { dateText } from '../../../lib/date';
import { initials } from '../../../lib/panel-nav';
import { AddText, CityCell } from '../_admin/ControlTable';
import { Fact } from '../_admin/InfoCard';
import { ADMIN_TONE } from '../_admin/listing-types';
import { flagTexts, stateLabel, STATE_TONE } from '../_admin/member-types';
import { useRefresh } from '../_admin/useRefresh';
import enquiry from '../_enquiry/Enquiry.module.css';
import { STATE_TONE as ASKED_TONE } from '../_enquiry/enquiry-types';
import property from '../_property/Property.module.css';
import { headOf, placeOf, priceOf } from '../_property/property-types';
import { LISTING_RIGHTS } from '../../../lib/panel-menu';
import { useMember } from '../member-context';
import { ReraNumber } from '../ReraNumber';
import support from '../_support/Support.module.css';
import { TICKET_TONE } from '../_support/support-types';
import tickets from '../_tickets/Tickets.module.css';
import styles from './Care.module.css';
import type { CareMemberFull } from './care-types';
import { HelpCard } from './HelpCard';
import { NumberBox } from './NumberBox';
import { Talks } from './Talks';

const PART = `${property.card} ${property.part}`;

/** One member, as support sees him (P7 "Member detail"; Phase 9.5): mostly to read. Who he is and what was said lead; nothing private of a broker is here. */
export function CareMember({ id }: { id: string }) {
  const { messages, locale } = usePreferences();
  const { care: t, admin: a, support: s } = messages;
  const { rights } = useMember();
  const [member, setMember] = useState<CareMemberFull | null>(null);
  const [problem, setProblem] = useState<'missing' | 'failed' | null>(null);
  const [called, setCalled] = useState(false);
  const load = useCallback(async () => {
    const res = await api<CareMemberFull>(`/care/members/${encodeURIComponent(id)}`);
    if (res.ok) setMember(res.data);
    setProblem(res.ok ? null : res.status === 404 || res.status === 400 ? 'missing' : 'failed');
  }, [id]);
  useRefresh(load);
  if (problem === 'missing') return <EmptyState title={a.notFound} />;
  if (!member) return problem ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={4} label={messages.common.loading} />;
  const m = member;
  const head = (l: Parameters<typeof headOf>[0]) => headOf(l, messages, locale);

  const edits = rights?.includes('listings.edit') === true;
  const add =
    edits && ['CUSTOMER', 'BROKER', 'DEVELOPER'].includes(m.role) && ['ACTIVE', 'DEMO'].includes(m.status) ? (
      <Link href={`/app/members/${id}/add`} prefetch={false} className={property.act}>
        <AddText text={messages.listingHelp.addFor} />
      </Link>
    ) : null;
  return (
    <div className={`${tickets.one} ${styles.cards}`}>
      <div className={`${tickets.talk} ${tickets.form}`}>
        <section className={PART} aria-label={m.fullName}>
          <div className={styles.head}>
            <div className={enquiry.person}>
              <span className={enquiry.face} aria-hidden="true">
                {initials(m.fullName)}
              </span>
              <div>
                <h2 className={enquiry.name}>{m.fullName}</h2>
                <div className={tickets.who}>
                  <span>{messages.panel.role[m.role]}</span>
                  {m.city ? <CityCell city={m.city} /> : null}
                </div>
              </div>
            </div>
            <Badge tone={STATE_TONE[m.status]}>{stateLabel(a, m, locale)}</Badge>
          </div>
          {flagTexts(a, m.flags).map((text) => (
            <p key={text} className={styles.flag}>
              {text}
            </p>
          ))}
          <NumberBox path={`/care/members/${id}/number`} phone={m.phone} words={fill(t.hello, { name: m.fullName })} onUse={() => setCalled(true)} />
          <dl className={support.facts}>
            <Fact label={a.email}>
              {m.email} <Badge tone={m.emailVerified ? 'verified' : 'warn'}>{m.emailVerified ? a.verified : a.notVerified}</Badge>
            </Fact>
            <Fact label={a.phone}>{m.phone ? <Badge tone={m.phoneVerified ? 'verified' : 'warn'}>{m.phoneVerified ? a.verified : a.notVerified}</Badge> : a.none}</Fact>
            {m.business ? <Fact label={t.business}>{m.business}</Fact> : null}
          </dl>
        </section>
        <Talks id={id} called={called} onCalled={() => setCalled(false)} />
      </div>

      {m.help ? <HelpCard member={m} help={m.help} onDone={() => void load()} /> : null}

      <section className={PART} aria-label={a.account}>
        <h2 className={property.partTitle}>{a.account}</h2>
        <dl className={support.facts}>
          <Fact label={a.joinedLabel}>{dateText(m.createdAt)}</Fact>
          {m.kinds.length > 0 ? <Fact label={messages.customer.kindLabel}>{m.kinds.map((k) => messages.customer.kindNames[k as keyof typeof messages.customer.kindNames]).join(', ')}</Fact> : null}
          {m.teamRole ? <Fact label={messages.myTeam.title}>{messages.myTeam.roles[m.teamRole as keyof typeof messages.myTeam.roles]}</Fact> : null}
          {m.rera ? (
            <Fact label={messages.rera.short}>
              <ReraNumber value={m.rera} /> <Badge tone="verified">{a.verified}</Badge>
            </Fact>
          ) : null}
          {m.shopChecked ? (
            <Fact label={t.badge}>
              <Badge tone="verified">{t.yes}</Badge>
            </Fact>
          ) : null}
          {m.mergedInto ? (
            <Fact label={a.mergedInto}>
              <Link href={`/app/members/${m.mergedInto.id}`} prefetch={false} className={tickets.openLink}>
                {m.mergedInto.fullName}
              </Link>
            </Fact>
          ) : null}
          {m.demoDaysLeft !== null && m.demoTotalDays !== null ? <Fact label={a.demoLabel}>{fill(a.demoDays, { n: m.demoDaysLeft, t: m.demoTotalDays })}</Fact> : m.status === 'DEMO_EXPIRED' ? <Fact label={a.demoLabel}>{m.demoEndsAt ? `${a.demoOver} · ${dateText(m.demoEndsAt)}` : a.demoOver}</Fact> : null}
          {m.status === 'SUSPENDED' ? <Fact label={a.suspendedUntil}>{m.suspendedUntil ? dateText(m.suspendedUntil) : a.untilOpened}</Fact> : null}
          <Fact label={a.twoStep}>{m.twoFactorOn ? messages.twoFactor.on : messages.twoFactor.off}</Fact>
          <Fact label={a.devices}>{m.devicesLoggedIn}</Fact>
          <Fact label={a.lastSeen}>{m.lastSeenAt ? ago(m.lastSeenAt, locale) || messages.settings.justNow : a.never}</Fact>
        </dl>
      </section>

      {m.tickets ? (
        <Part title={t.tickets} total={m.tickets.total} none={t.ticketsNone}>
          {m.tickets.items.map((o) => (
            <li key={o.id}>
              <Link href={`/app/tickets/${o.id}`} aria-label={`${a.view}: ${fill(s.number, { n: o.number })}`} prefetch={false}>
                <span>
                  <b>{`${o.number} · ${s.kinds[o.category]}`}</b>
                  <small>{dateText(o.at)}</small>
                </span>
                <Badge tone={TICKET_TONE[o.status]}>{messages.tickets.states[o.status]}</Badge>
                <Icon path={ICON.chevronRight} size={16} strokeWidth={2.2} />
              </Link>
            </li>
          ))}
        </Part>
      ) : null}

      <Part title={t.listings} total={m.listings.total} none={t.listingsNone} foot={add}>
        {m.listings.items.map((l) => {
          const inside = (
            <>
              <span>
                <b>{head(l)}</b>
                <small>{[priceOf(l, messages), placeOf(l, locale)].filter(Boolean).join(' · ')}</small>
              </span>
              <Badge tone={ADMIN_TONE[l.status]}>{messages.listings.state[l.status]}</Badge>
            </>
          );
          return (
            <li key={l.id}>
              {l.status === 'DRAFT' ? (
                // Only what Aangan writes for him comes here; his own drafts nobody sees.
                edits ? <Link href={`/app/listings/${l.id}/edit`} prefetch={false} aria-label={`${messages.listingHelp.draft}: ${head(l)}`}>{inside}<Icon path={ICON.chevronRight} size={16} strokeWidth={2.2} /></Link> : <div>{inside}</div>
              ) : LISTING_RIGHTS.some((right) => rights?.includes(right)) ? (
                <Link href={`/app/listings/${l.id}`} prefetch={false} aria-label={`${a.view}: ${head(l)}`}>
                  {inside}
                  <Icon path={ICON.chevronRight} size={16} strokeWidth={2.2} />
                </Link>
              ) : l.status === 'LIVE' ? (
                <a href={`/property/${l.id}`} target="_blank" rel="noopener noreferrer" aria-label={`${a.view}: ${head(l)}`}>
                  {inside}
                  <Icon path={ICON.chevronRight} size={16} strokeWidth={2.2} />
                </a>
              ) : (
                <div>{inside}</div>
              )}
            </li>
          );
        })}
      </Part>

      <Part title={t.enquiries} total={m.enquiries.total} none={t.enquiriesNone} note={m.role === 'CUSTOMER' ? t.enquiriesNote : undefined}>
        {m.enquiries.items.map((e) => (
          <li key={e.id}>
            <div>
              <span>
                <b>{e.listing ? head(e.listing) : (e.name ?? t.gone)}</b>
                <small>{dateText(e.at)}</small>
              </span>
              <Badge tone={ASKED_TONE[e.status]}>{messages.enquiry.states[e.status]}</Badge>
            </div>
          </li>
        ))}
      </Part>
    </div>
  );
}

/** The newest few of something, and how many there are. */
function Part({ title, total, none, note, foot, children }: { title: string; total: number; none: string; note?: string; /** What can be done here. */ foot?: ReactNode; children: ReactNode }) {
  return (
    <section className={PART} aria-label={title}>
      <h2 className={property.partTitle}>{total ? `${title} (${total})` : title}</h2>
      {total ? <ul className={tickets.others}>{children}</ul> : <p className={styles.quiet}>{none}</p>}
      {note ? <p className={styles.quiet}>{note}</p> : null}
      {foot}
    </section>
  );
}
