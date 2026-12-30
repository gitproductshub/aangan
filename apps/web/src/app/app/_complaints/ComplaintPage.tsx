'use client';

import type { ComplaintEnd } from '@aangan/validation';
import Link from 'next/link';
import { type ReactNode, useCallback, useState } from 'react';
import { Badge } from '../../../components/Chip';
import { EmptyState } from '../../../components/EmptyState';
import { Icon, ICON } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { PropertyTile } from '../../../components/property/PropertyTile';
import { SkeletonList } from '../../../components/Skeleton';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { dateText } from '../../../lib/date';
import { STAR } from '../../../lib/page-icons';
import { LISTING_RIGHTS } from '../../../lib/panel-menu';
import { initials, SECTION_ICON } from '../../../lib/panel-nav';
import { CityCell, TICK } from '../_admin/ControlTable';
import { ADMIN_TONE, stateText } from '../_admin/listing-types';
import { useRefresh } from '../_admin/useRefresh';
import care from '../_care/Care.module.css';
import enquiry from '../_enquiry/Enquiry.module.css';
import find from '../_find/Find.module.css';
import { useMember } from '../member-context';
import property from '../_property/Property.module.css';
import support from '../_support/Support.module.css';
import tickets from '../_tickets/Tickets.module.css';
import { type ComplaintFull, type ComplaintPerson, type ComplaintRating, END_TONE, whatOf } from './complaint-types';
import styles from './Complaints.module.css';
import { DecideDialog, SendOnCard, WhoCard } from './ComplaintSteps';

const PART = `${property.card} ${property.part}`;
const PAUSE = 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M10 9v6M14 9v6';
const EYE_OFF = 'M3 3l18 18M10.600 10.600a2 2 0 0 0 2.800 2.800M9.400 5.400A9.500 9.500 0 0 1 12 5c3.600 0 6.600 2.300 9 7a14 14 0 0 1-2.100 3.100M6.200 6.500C4.900 7.600 3.900 9.400 3 12c2.400 4.700 5.400 7 9 7a8.700 8.700 0 0 0 4.200-1.100';
const WARN = 'M12 9v4M12 16.500v.01M10.300 4.300L2.800 17a2 2 0 0 0 1.700 3h15a2 2 0 0 0 1.700-3L13.700 4.300a2 2 0 0 0-3.400 0z';
const MARK: Record<ComplaintEnd, string> = { WARNED: WARN, HIDDEN: EYE_OFF, SUSPENDED: PAUSE, RATING_OUT: STAR, DONE: TICK, NOTHING: ICON.close };

/** One complaint: what was said, about whom and what we know of him, and what Aangan does (P7 "Action"; Phase 9.9). */
export function ComplaintPage({ id }: { id: string }) {
  const { messages } = usePreferences();
  const t = messages.complaints;
  const [one, setOne] = useState<ComplaintFull | null>(null);
  const [failed, setFailed] = useState<'gone' | 'load' | null>(null);
  const load = useCallback(async () => {
    const res = await api<ComplaintFull>(`/complaints/${id}`);
    setFailed(res.ok ? null : res.status === 404 || res.status === 400 ? 'gone' : 'load');
    if (res.ok) setOne(res.data);
  }, [id]);
  useRefresh(load);

  if (failed === 'gone')
    return (
      <EmptyState
        title={t.gone}
        action={
          <Link href="/app/complaints" className={find.goFind}>
            {t.all}
          </Link>
        }
      />
    );
  if (!one) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={4} label={messages.common.loading} />;
  const todo = <div className={styles.todo}>{one.outcome ? <Ended one={one} /> : <Decide one={one} onDone={load} />}</div>;
  // Stars: nobody stands at the side, so what to do goes there.
  const alone = one.kind === 'RATING' && !one.about;
  return (
    <div className={styles.one}>
      <div className={styles.side}>
        <Said one={one} />
        {one.ratings.length > 0 ? <Stars one={one} onDone={load} /> : null}
        {alone ? null : todo}
      </div>
      <div className={styles.side}>
        {alone ? todo : null}
        <About one={one} onDone={load} />
        <div className={styles.before}>
          <Before one={one} />
        </div>
      </div>
    </div>
  );
}

function Who({ person, name }: { person: ComplaintPerson | null; name: string }) {
  const { messages } = usePreferences();
  return (
    <div className={enquiry.person}>
      <span className={enquiry.face} aria-hidden="true">
        {initials(person?.name ?? name)}
      </span>
      <div>
        <h3 className={enquiry.name}>{person?.name ?? name}</h3>
        {person ? (
          <div className={tickets.who}>
            <span>{messages.panel.role[person.role]}</span>
            {person.city ? <CityCell city={person.city} /> : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function Said({ one }: { one: ComplaintFull }) {
  const { messages } = usePreferences();
  const t = messages.complaints;
  const { role, rights } = useMember();
  return (
    <section className={PART} aria-label={t.said}>
      <div className={support.head}>
        <h2 className={property.partTitle}>{whatOf(messages, one)}</h2>
        {one.outcome ? <Badge tone={END_TONE[one.outcome]}>{t.ends[one.outcome]}</Badge> : one.sentOn ? <Badge tone="warn">{t.views.SENT}</Badge> : null}
      </div>
      <ul className={styles.said}>
        {one.said.map((s) => (
          <li key={s.id}>
            <Who person={s.from} name={t.noAccount} />
            {s.reason && one.said.length > 1 ? <b>{messages.help.report.reasons[s.reason]}</b> : null}
            <p>{s.words ?? t.noWords}</p>
            <small>{dateText(s.at)}</small>
          </li>
        ))}
      </ul>
      <p className={care.quiet}>{t.secret}</p>
      {one.ticket && (role === 'SUPER_ADMIN' || rights?.includes('tickets.work')) ? (
        <Link href={`/app/tickets/${one.ticket.id}`} className={`${property.act} ${tickets.open}`} prefetch={false}>
          {fill(t.ticket, { n: one.ticket.number })}
        </Link>
      ) : null}
    </section>
  );
}

function About({ one, onDone }: { one: ComplaintFull; onDone: () => Promise<void> }) {
  const { messages } = usePreferences();
  const t = messages.complaints;
  const { role, rights = [] } = useMember();
  const [asking, setAsking] = useState(false);
  const admin = role === 'SUPER_ADMIN';
  const { listing, about } = one;
  if (one.kind === 'RATING' && !about) return null;
  const opens = listing && (admin || LISTING_RIGHTS.some((r) => rights.includes(r)));
  return (
    <section className={PART} aria-label={t.about}>
      <h2 className={property.partTitle}>{t.about}</h2>
      {listing ? (
        <div className={styles.tile}>
          <PropertyTile line={listing} href={opens ? `/app/listings/${listing.id}` : `/property/${listing.id}`} state={<Badge tone={ADMIN_TONE[listing.status]}>{stateText(listing, messages)}</Badge>} />
        </div>
      ) : null}
      {about ? <Who person={about} name="" /> : null}
      {!listing && !about ? (
        <>
          <p className={care.quiet}>{t.nobodySub}</p>
          {one.outcome ? null : (
            <button type="button" className={`${property.act} ${tickets.open}`} onClick={() => setAsking(true)}>
              {t.sayWho}
            </button>
          )}
        </>
      ) : null}
      {about && !one.test && (admin || rights.includes('members.view')) ? (
        <Link href={`/app/members/${about.id}`} className={`${property.act} ${tickets.open}`} prefetch={false}>
          {messages.tickets.member}
        </Link>
      ) : null}
      {asking ? <WhoCard id={one.id} onClose={() => setAsking(false)} onDone={onDone} /> : null}
    </section>
  );
}

/** What can be done, the usual one first; each asks why. */
function Decide({ one, onDone }: { one: ComplaintFull; onDone: () => Promise<void> }) {
  const { messages } = usePreferences();
  const t = messages.complaints;
  const admin = useMember().role === 'SUPER_ADMIN';
  const [step, setStep] = useState<ComplaintEnd | 'SEND' | null>(null);
  const row = (key: string, icon: string, [title = '', sub = '']: readonly string[], onClick: () => void, danger = false): ReactNode => (
    <li key={key}>
      <button type="button" data-danger={danger || undefined} onClick={onClick}>
        <span className={care.helpMark} aria-hidden="true">
          <Icon path={icon} size={20} strokeWidth={1.9} />
        </span>
        <span className={care.helpText}>
          <b>{title}</b>
          <small>{sub}</small>
        </span>
        <Icon path={ICON.chevronRight} size={18} strokeWidth={2.2} />
      </button>
    </li>
  );
  return (
    <section className={PART} aria-label={t.todo}>
      <h2 className={property.partTitle}>{t.todo}</h2>
      {one.sentOnWords ? (
        <p className={care.flag}>
          <b>{t.sentOnFor}</b> {one.sentOnWords}
        </p>
      ) : null}
      <ul className={care.helps}>
        {one.ends.filter((end) => end !== 'RATING_OUT').map((end) => row(end, MARK[end], t.steps[end], () => setStep(end), end === 'HIDDEN' || end === 'SUSPENDED'))}
        {admin || one.sentOn ? null : row('SEND', SECTION_ICON.approvals, t.steps.SEND, () => setStep('SEND'))}
      </ul>
      {step === 'SEND' ? <SendOnCard id={one.id} onClose={() => setStep(null)} onDone={onDone} /> : step ? <DecideDialog one={one} end={step} onClose={() => setStep(null)} onDone={onDone} /> : null}
    </section>
  );
}

/** The stars he got: one that is not fair can go. Staff never see whose they are. */
function Stars({ one, onDone }: { one: ComplaintFull; onDone: () => Promise<void> }) {
  const { messages } = usePreferences();
  const t = messages.complaints;
  const points: Record<string, string> = { ...messages.help.rate.points, ...messages.site.vendors.points };
  const [out, setOut] = useState<ComplaintRating | null>(null);
  return (
    <section className={PART} aria-label={t.stars}>
      <h2 className={property.partTitle}>{t.stars}</h2>
      <p className={care.quiet}>{t.starsSub}</p>
      <ul className={styles.stars}>
        {one.ratings.map((r) => (
          <li key={r.id}>
            <div>
              <p className={styles.star} data-low={r.stars <= 2 || undefined}>
                <Icon path={STAR} size={17} strokeWidth={2} />
                <b>{`${r.stars} / 5`}</b>
                <span>{dateText(r.at)}</span>
              </p>
              {r.points.length > 0 ? <p>{r.points.map((p) => points[p] ?? p).join(', ')}</p> : null}
              {r.words ? <p>{r.words}</p> : null}
              {r.name ? <p>{r.name}</p> : null}
              <small>{fill(t.giver, { d: dateText(r.since), n: r.given, m: r.low })}</small>
            </div>
            {r.out ? (
              <Badge tone="off">{t.isOut}</Badge>
            ) : one.outcome ? null : (
              <button type="button" className={property.act} onClick={() => setOut(r)}>
                {t.takeOut}
              </button>
            )}
          </li>
        ))}
      </ul>
      {out ? <DecideDialog one={one} end="RATING_OUT" ratingId={out.id} onClose={() => setOut(null)} onDone={onDone} /> : null}
    </section>
  );
}

function Ended({ one }: { one: ComplaintFull }) {
  const { messages } = usePreferences();
  const t = messages.complaints;
  if (!one.outcome || !one.doneAt) return null;
  return (
    <section className={PART} aria-label={t.what2}>
      <div className={support.head}>
        <h2 className={property.partTitle}>{t.what2}</h2>
        <Badge tone={END_TONE[one.outcome]}>{t.ends[one.outcome]}</Badge>
      </div>
      {one.doneWords ? <p className={styles.why}>{one.doneWords}</p> : null}
      <p className={care.quiet}>{[one.days ? fill(t.forDays, { n: one.days }) : null, one.doneBy, dateText(one.doneAt)].filter(Boolean).join(' · ')}</p>
      <p className={care.quiet}>{t.told}</p>
    </section>
  );
}

/** Was there something about him before? */
function Before({ one }: { one: ComplaintFull }) {
  const { messages } = usePreferences();
  const t = messages.complaints;
  if (!one.about) return null;
  return (
    <section className={PART} aria-label={t.before}>
      <h2 className={property.partTitle}>{t.before}</h2>
      <p className={care.quiet}>{one.beforeCount === 0 ? t.beforeNone : fill(t.beforeN, { n: one.beforeCount, m: one.beforeBad })}</p>
      {one.before.length > 0 ? (
        <ul className={tickets.others}>
          {one.before.map((b) => (
            <li key={b.id}>
              <Link href={`/app/complaints/${b.id}`} prefetch={false} aria-label={`${messages.admin.view}: ${t.kinds[b.kind]}, ${dateText(b.at)}`}>
                <span>
                  <b>{t.kinds[b.kind]}</b>
                  <small>{dateText(b.at)}</small>
                </span>
                {b.outcome ? <Badge tone={END_TONE[b.outcome]}>{t.ends[b.outcome]}</Badge> : <Badge tone="warn">{t.views.OPEN}</Badge>}
                <Icon path={ICON.chevronRight} size={16} strokeWidth={2.2} />
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
