'use client';

import { TICKET_CATEGORIES, TICKET_PRIORITIES } from '@aangan/validation';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Badge } from '../../../components/Chip';
import { EmptyState } from '../../../components/EmptyState';
import { Icon, ICON } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { useMessages } from '../../../components/PreferencesProvider';
import { SelectBox } from '../../../components/SelectBox';
import { SkeletonList } from '../../../components/Skeleton';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { dateText } from '../../../lib/date';
import { initials } from '../../../lib/panel-nav';
import { CityCell } from '../_admin/ControlTable';
import { staffRoleName } from '../_admin/audit-text';
import { Fact } from '../_admin/InfoCard';
import { useRefresh } from '../_admin/useRefresh';
import { NumberBox } from '../_care/NumberBox';
import enquiry from '../_enquiry/Enquiry.module.css';
import find from '../_find/Find.module.css';
import { useMember } from '../member-context';
import property from '../_property/Property.module.css';
import support from '../_support/Support.module.css';
import { TICKET_TONE } from '../_support/support-types';
import { TicketTalk } from '../_support/TicketTalk';
import { MakeComplaint } from '../_complaints/ComplaintSteps';
import { AnswerBox } from './AnswerBox';
import { AskAgreement, TicketAgreements } from './TicketAgreements';
import { LookedAt, Merge, SendOn } from './TicketSteps';
import { eventText, forDeveloper, isLate, nameOf, type TeamTicket, ticketError, type TicketPerson, whenOf } from './ticket-types';
import styles from './Tickets.module.css';

const PART = `${property.card} ${property.part}`;

/** One ticket for the team: what was said and the answer; how it stands and who has it; who he is; what the app sent along. */
export function TeamTicketPage({ id }: { id: string }) {
  const messages = useMessages();
  const { tickets: t, common } = messages;
  const [ticket, setTicket] = useState<TeamTicket | null>(null);
  const [failed, setFailed] = useState<'gone' | 'load' | null>(null);
  const load = useCallback(async () => {
    const res = await api<TeamTicket>(`/tickets/${id}`);
    setFailed(res.ok ? null : res.status === 404 || res.status === 400 ? 'gone' : 'load');
    if (res.ok) setTicket(res.data);
  }, [id]);
  useRefresh(load);

  if (failed === 'gone')
    return (
      <EmptyState
        title={t.gone}
        sub={t.goneSub}
        action={
          <Link href="/app/tickets" className={find.goFind}>
            {t.all}
          </Link>
        }
      />
    );
  if (!ticket) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={4} label={common.loading} />;
  return (
    <div className={styles.one}>
      <section className={`${PART} ${styles.talk}`} aria-label={fill(messages.support.number, { n: ticket.number })}>
        {/* Our side stands at the right, whoever of the team wrote it. */}
        <TicketTalk list={ticket.list.map((m) => ({ ...m, mine: m.by !== null }))} name={(m) => m.by ?? nameOf(messages, ticket)} happened={(m) => eventText(messages, m)} />
        <AnswerBox ticket={ticket} onDone={load} />
      </section>
      <Standing ticket={ticket} onDone={load} />
      <TicketAgreements ticket={ticket} onDone={load} />
      <Person ticket={ticket} />
      <Others ticket={ticket} />
      <SentAlong ticket={ticket} />
    </div>
  );
}

/** How it stands: urgent or not, about what, till when, and who has it. */
function Standing({ ticket, onDone }: { ticket: TeamTicket; onDone: () => Promise<void> }) {
  const messages = useMessages();
  const { tickets: t, support: s } = messages;
  const me = useMember();
  const toast = useToast();
  const [people, setPeople] = useState<TicketPerson[]>([]);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<'send' | 'back' | 'merge' | 'complaint' | 'agreement' | null>(null);
  const router = useRouter();
  // One of a test account stays with the test staff.
  const lead = ticket.lead && !ticket.test;
  const { id, assigned, category, priority, status, sentTo } = ticket;
  const closed = status === 'CLOSED';
  const running = !closed && status !== 'SOLVED';
  useEffect(() => {
    if (lead) void api<TicketPerson[]>('/tickets/people').then((res) => res.ok && setPeople(res.data));
  }, [lead, assigned?.id]);
  const send = async (path: 'change' | 'assign', body: object, done: Parameters<typeof toast>[0]) => {
    setBusy(true);
    const res = await api(`/tickets/${id}/${path}`, { method: 'POST', body });
    await onDone();
    setBusy(false);
    toast(res.ok ? done : ticketError(t, res.error.code));
  };
  const give = (to: string | null) => {
    const name = people.find((p) => p.id === to)?.name;
    return send('assign', { to }, to === null ? t.gaveBack : to === me.id ? t.took : { name: name ?? '', text: t.gave });
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(forDeveloper(ticket));
      toast(t.copied);
    } catch {
      toast(t.copyFailed);
    }
  };
  const choice = (label: string, value: string, text: string, options: { value: string; label: string }[], onChange: (value: string) => void) => (
    <div className={styles.choice}>
      <span>{label}</span>
      <SelectBox className={styles.value} label={label} text={text} value={value} options={options} onChange={(next) => next !== value && !busy && onChange(next)} />
    </div>
  );
  const states = (['OPEN', 'WAITING', 'SOLVED'] as const).map((v) => ({ value: v as string, label: t.states[v] }));
  const roleOf = (p: TicketPerson) => (p.role ? staffRoleName(messages, p.role) : messages.panel.role.SUPER_ADMIN);
  return (
    <section className={`${PART} ${styles.standing}`} aria-busy={busy}>
      <div className={support.head}>
        <h2 className={property.partTitle}>{fill(s.number, { n: ticket.number })}</h2>
        <div className={styles.marks}>
          {ticket.test ? <Badge tone="warn">{messages.switchPanel.tag}</Badge> : null}
          {priority === 'URGENT' ? <Badge tone="bad">{t.priorities.URGENT}</Badge> : null}
          <Badge tone={TICKET_TONE[status]}>{t.states[status]}</Badge>
        </div>
      </div>
      <dl className={support.facts}>
        {ticket.dueAt ? (
          <Fact label={t.by}>
            <span className={isLate(ticket) ? styles.late : undefined}>{whenOf(ticket.dueAt)}</span>
          </Fact>
        ) : null}
        {ticket.closesAt ? <Fact label={t.closes}>{whenOf(ticket.closesAt)}</Fact> : null}
        {ticket.stars ? <Fact label={t.stars}>{`${ticket.stars} / 5`}</Fact> : null}
        {lead && !closed ? null : <Fact label={t.has}>{assigned?.name ?? t.nobody}</Fact>}
        {sentTo ? (
          <Fact label={t.withThem}>
            <Badge tone="warn">{t.sentTo[sentTo]}</Badge>
          </Fact>
        ) : null}
      </dl>
      {closed ? null : (
      <div className={styles.choices}>
        {lead
          ? choice(t.has, assigned?.id ?? '', assigned?.name ?? t.nobody, [{ value: '', label: t.nobody }, ...(assigned && !people.some((p) => p.id === assigned.id) ? [{ value: assigned.id, label: assigned.name }] : []), ...people.map((p) => ({ value: p.id, label: `${p.name}, ${roleOf(p)} (${p.waiting})` }))], (to) => void give(to || null))
          : null}
        {choice(t.status, status, t.states[status], states.some((o) => o.value === status) ? states : [{ value: status, label: t.states[status] }, ...states], (next) => void send('change', { status: next }, t.saved))}
        {category === 'WARNING' ? null : choice(t.kind, category, s.kinds[category], TICKET_CATEGORIES.map((c) => ({ value: c, label: s.kinds[c] })), (next) => void send('change', { category: next }, t.saved))}
        {choice(t.priority, priority, t.priorities[priority], TICKET_PRIORITIES.map((p) => ({ value: p, label: t.priorities[p] })), (next) => void send('change', { priority: next }, t.saved))}
      </div>
      )}
      {closed ? (
        <button type="button" className={`${property.act} ${property.first}`} disabled={busy} onClick={() => void send('change', { status: 'OPEN' }, t.opened)}>
          {t.openAgain}
        </button>
      ) : assigned?.id === me.id ? (
        lead ? null : (
          <button type="button" className={property.act} disabled={busy} onClick={() => void give(null)}>
            {t.giveBack}
          </button>
        )
      ) : (assigned === null || lead) && !ticket.test ? (
        <button type="button" className={`${property.act} ${property.first}`} disabled={busy} onClick={() => void give(me.id)}>
          {t.take}
        </button>
      ) : null}
      {closed ? null : (
        <div className={property.acts}>
          {running && sentTo ? (
            <button type="button" className={property.act} disabled={busy} onClick={() => setStep('back')}>
              {t.lookedAt}
            </button>
          ) : running ? (
            <button type="button" className={property.act} disabled={busy} onClick={() => setStep('send')}>
              {t.sendOn}
            </button>
          ) : null}
          <button type="button" className={property.act} disabled={busy} onClick={() => setStep('merge')}>
            {t.merge}
          </button>
          {category !== 'WARNING' && (me.role === 'SUPER_ADMIN' || me.rights?.includes('complaints.work')) ? (
            <button type="button" className={property.act} disabled={busy} onClick={() => setStep('complaint')}>
              {messages.complaints.make}
            </button>
          ) : null}
          {me.role === 'STAFF' && running && !sentTo && ticket.member && !ticket.gone ? (
            <button type="button" className={property.act} disabled={busy} onClick={() => setStep('agreement')}>
              {messages.ticketAgreement.ask}
            </button>
          ) : null}
          {sentTo === 'DEVELOPER' ? (
            <button type="button" className={property.act} onClick={() => void copy()}>
              {t.copyFor}
            </button>
          ) : null}
        </div>
      )}
      {step === 'send' ? <SendOn id={id} onClose={() => setStep(null)} onDone={onDone} /> : null}
      {step === 'back' ? <LookedAt id={id} onClose={() => setStep(null)} onDone={onDone} /> : null}
      {step === 'complaint' ? <MakeComplaint ticket={ticket} onClose={() => setStep(null)} /> : null}
      {step === 'agreement' ? <AskAgreement id={id} onClose={() => setStep(null)} onDone={onDone} /> : null}
      {step === 'merge' ? <Merge ticket={ticket} onClose={() => setStep(null)} onDone={(into) => router.replace(`/app/tickets/${into}`)} /> : null}
    </section>
  );
}

/** Who he is. His number opens on a tap, and that is written down. */
function Person({ ticket }: { ticket: TeamTicket }) {
  const messages = useMessages();
  const { tickets: t } = messages;
  const { role, rights } = useMember();
  const name = nameOf(messages, ticket);
  return (
    <section className={PART} aria-label={name}>
      <div className={enquiry.person}>
        <span className={enquiry.face} aria-hidden="true">
          {initials(name)}
        </span>
        <div>
          <h2 className={enquiry.name}>{name}</h2>
          <div className={styles.who}>
            <span>{ticket.member ? messages.panel.role[ticket.member.role] : t.noAccount}</span>
            {ticket.member?.city ? <CityCell city={ticket.member.city} /> : null}
          </div>
        </div>
      </div>
      <NumberBox path={`/tickets/${ticket.id}/number`} phone={ticket.phone} words={fill(t.hello, { name, n: ticket.number })} />
      <dl className={support.facts}>
        {ticket.phone ? null : <Fact label={messages.admin.phone}>{t.noPhone}</Fact>}
        {ticket.email ? <Fact label={messages.admin.email}>{ticket.email}</Fact> : null}
      </dl>
      {ticket.member && !ticket.gone && !ticket.test && (role === 'SUPER_ADMIN' || rights?.includes('members.view')) ? (
        <Link href={`/app/members/${ticket.member.id}`} className={`${property.act} ${styles.open}`} prefetch={false}>
          {t.member}
        </Link>
      ) : null}
    </section>
  );
}

/** What he asked before (P7 "Purani history"): the newest of his other tickets. */
function Others({ ticket }: { ticket: TeamTicket }) {
  const { tickets: t, support: s, admin: a } = useMessages();
  if (ticket.others === 0) return null;
  return (
    <section className={PART} aria-label={t.others}>
      <h2 className={property.partTitle}>{`${t.others} (${ticket.others})`}</h2>
      <ul className={styles.others}>
        {ticket.otherList.map((o) => (
          <li key={o.id}>
            <Link href={`/app/tickets/${o.id}`} aria-label={`${a.view}: ${fill(s.number, { n: o.number })}`}>
              <span>
                <b>{`${o.number} · ${s.kinds[o.category]}`}</b>
                <small>{dateText(o.at)}</small>
              </span>
              <Badge tone={TICKET_TONE[o.status]}>{t.states[o.status]}</Badge>
              <Icon path={ICON.chevronRight} size={16} strokeWidth={2.2} />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** What the app sent along by itself (P7): where he was, with which phone, and which error. */
function SentAlong({ ticket }: { ticket: TeamTicket }) {
  const { tickets: t, support: s } = useMessages();
  const { screen, device, appVersion, errorCode, listing } = ticket;
  return (
    <section className={PART} aria-label={t.auto}>
      <h2 className={property.partTitle}>{t.sources[ticket.source]}</h2>
      <dl className={support.facts}>
        <Fact label={s.since}>{whenOf(ticket.at)}</Fact>
        {screen ? <Fact label={t.page}>{screen}</Fact> : null}
        {listing ? (
          <Fact label={t.property}>
            {listing.live ? (
              <a href={`/property/${listing.id}`} target="_blank" rel="noopener noreferrer" className={styles.openLink}>
                {t.openProperty}
              </a>
            ) : (
              listing.id.slice(0, 8)
            )}
          </Fact>
        ) : null}
        {device ? <Fact label={t.device}>{device}</Fact> : null}
        {appVersion ? <Fact label={t.version}>{appVersion.slice(0, 12)}</Fact> : null}
        {errorCode ? <Fact label={t.error}>{errorCode}</Fact> : null}
      </dl>
    </section>
  );
}
