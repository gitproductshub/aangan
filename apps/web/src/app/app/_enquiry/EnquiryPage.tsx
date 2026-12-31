'use client';

import { ENQUIRY_STATES, type EnquiryState, LIMITS } from '@aangan/validation';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Button } from '../../../components/Button';
import { EmptyState } from '../../../components/EmptyState';
import { Icon, ICON } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { OptionGroup } from '../../../components/OptionGroup';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { TextArea } from '../../../components/TextArea';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { dateText } from '../../../lib/date';
import { REFRESH_EVENT } from '../../../lib/live';
import { initials } from '../../../lib/panel-nav';
import { useUnfinished } from '../../../lib/unfinished';
import { useRefresh } from '../_admin/useRefresh';
import { KeepCustomer } from '../_customers/KeepCustomer';
import find from '../_find/Find.module.css';
import { RateCard } from '../_help/RateCard';
import { useMember } from '../member-context';
import { WaitsCard } from '../_plan/WaitsCard';
import { Picture } from '../_property/Preview';
import property from '../_property/Property.module.css';
import { priceOf } from '../_property/property-types';
import { AskedPicture } from './AskedPicture';
import { AutoReply, ContactLinks } from './ContactLinks';
import { askedText, type EnquiryFull, stillUp, toWhom, whatOf, wordsOf, wrongText } from './enquiry-types';
import styles from './Enquiry.module.css';
import { VisitCard } from './VisitCard';

/** One enquiry: who, how to reach them, the visit, and for the owner how far he is and his own note (Common p3). */
export function EnquiryPage({ id }: { id: string }) {
  const { messages, locale } = usePreferences();
  const broker = useMember().role === 'BROKER';
  const [enquiry, setEnquiry] = useState<EnquiryFull | null>(null);
  const [failed, setFailed] = useState<'gone' | 'load' | null>(null);
  const load = useCallback(async () => {
    const res = await api<EnquiryFull>(`/enquiries/${id}`);
    setFailed(res.ok ? null : res.status === 404 || res.status === 400 ? 'gone' : 'load');
    if (res.ok) setEnquiry(res.data);
  }, [id]);
  useRefresh(load);
  const fresh = enquiry?.fresh ?? false;
  useEffect(() => {
    // Read now: the number at the menu goes down on every screen that is open.
    if (fresh) void api(`/enquiries/${id}/opened`, { method: 'POST', body: {} }).then((res) => res.ok && window.dispatchEvent(new Event(REFRESH_EVENT)));
  }, [fresh, id]);

  if (failed === 'gone')
    return (
      <EmptyState
        title={messages.enquiry.gone}
        sub={messages.enquiry.goneSub}
        action={
          <Link href="/app/enquiries" className={find.goFind}>
            {messages.panel.title.enquiries}
          </Link>
        }
      />
    );
  if (!enquiry) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={4} label={messages.common.loading} />;
  const { side, property: l, project, shop, toShop, waits } = enquiry;
  const t = wordsOf(messages, toWhom(enquiry));
  const mine = side === 'in';
  // Called or written: that is what "Contacted" means, so nobody has to tap it.
  const contacted = mine && enquiry.status === 'NEW' ? () => void api(`/enquiries/${id}/status`, { method: 'POST', body: { status: 'CONTACTED' } }).then(load) : undefined;
  return (
    <div className={styles.one}>
      <div className={styles.column}>
        {waits ? <WaitsCard at={enquiry.at} /> : null}
        {waits ? null : <section className={`${property.card} ${property.part}`} aria-label={mine ? t.person : t.owner}>
          <div className={styles.person}>
            <span className={styles.face} aria-hidden="true">
              {initials(enquiry.name ?? '?')}
            </span>
            <div>
              <h2 className={styles.name}>{enquiry.name ?? t.away}</h2>
              <p className={styles.role}>{[enquiry.broker ? t.ofBroker.owner : enquiry.contact ? fill(t.ofProject.talk, { n: enquiry.contact }) : null, fill(t.askedOn, { d: dateText(enquiry.at) })].filter(Boolean).join('  ·  ')}</p>
            </div>
          </div>
          <ContactLinks enquiry={enquiry} onUse={contacted} />
          <AutoReply enquiry={enquiry} />
          {broker && mine && enquiry.name ? <KeepCustomer enquiryId={id} /> : null}
        </section>}
        {toShop || waits ? null : <VisitCard enquiry={enquiry} open={stillUp(enquiry)} words={t.visit} onChanged={load} />}
      </div>
      <div className={styles.column}>
        {toShop && !waits && (mine || enquiry.words) ? (
          <section className={`${property.card} ${property.part}`}>
            <h3 className={property.partTitle}>{mine ? t.ofShop.wants : t.ofShop.wrote}</h3>
            <p className={enquiry.words ? styles.said : styles.quiet}>{enquiry.words ?? t.ofShop.noWords}</p>
          </section>
        ) : null}
        {toShop && mine ? null : l ? (
          <Link href={!mine ? `/app/find/${l.id}` : broker && !l.mine ? '/app/agreements?tab=active' : `/app/listings/${l.id}`} className={`${property.card} ${styles.which}`}>
            <span className={styles.shot}>
              <Picture listing={l} />
            </span>
            <span className={styles.lineText}>
              <b>{whatOf(l, messages, locale)}</b>
              <span className={styles.price}>{priceOf(l, messages)}</span>
            </span>
            <Icon path={ICON.chevronRight} size={18} className={styles.go} />
          </Link>
        ) : (project ?? shop) ? (
          <Link href={project ? `/app/find/projects/${project.id}` : `/app/find/vendors/${shop?.id}`} className={`${property.card} ${styles.which}`}>
            <span className={styles.shot}>
              <AskedPicture enquiry={enquiry} />
            </span>
            <span className={styles.lineText}>
              <b>{askedText(enquiry, messages, locale)}</b>
            </span>
            <Icon path={ICON.chevronRight} size={18} className={styles.go} />
          </Link>
        ) : (
          <p className={`${property.card} ${property.part} ${styles.quiet}`}>{t.noProperty}</p>
        )}
        {waits ? null : mine ? <HowFar path={`/enquiries/${id}`} example={t.notePh} status={enquiry.status} note={enquiry.note} onChanged={load} /> : enquiry.name === null || enquiry.contact !== null ? null : <RateCard enquiryId={id} shop={toShop} rating={enquiry.rating} onChanged={load} />}
        <p className={styles.quiet}>{toShop && mine ? t.ofShop.outsideIn : t.outside}</p>
      </div>
    </div>
  );
}

/** Only for who was asked: New / Contacted / Closed and a note. `sub`: who else reads it (a company, Phase 6.5). */
export function HowFar({ path, label, example, sub, onChanged, ...e }: { path: string; /** Whose note it is, when not "My note". */ label?: string; /** What such a note can say. */ example?: string; status: EnquiryState | null; note: string | null; sub?: string; onChanged: () => Promise<void> }) {
  const { messages } = usePreferences();
  const t = messages.enquiry;
  const toast = useToast();
  // null = as it is saved.
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const dirty = note !== null && note.trim() !== (e.note ?? '');
  useUnfinished(dirty, 'page', { hold: busy });
  const send = async (what: 'status' | 'note', body: object, done: string) => {
    setBusy(true);
    const res = await api(`${path}/${what}`, { method: 'POST', body });
    await onChanged();
    setBusy(false);
    toast(res.ok ? done : wrongText(res.error.code, t.wrong));
    if (res.ok && what === 'note') setNote(null);
  };
  return (
    <section className={`${property.card} ${property.part}`} aria-busy={busy}>
      <h3 className={property.partTitle}>{t.status}</h3>
      <div className={styles.how}>
        <OptionGroup label={t.status} value={e.status ?? 'NEW'} options={ENQUIRY_STATES.map((s) => ({ value: s, label: t.states[s] }))} onChange={(status: EnquiryState) => void send('status', { status }, messages.settings.saved)} />
      </div>
      <TextArea label={label ?? t.note} rows={3} style={{ minHeight: 88 }} value={note ?? e.note ?? ''} placeholder={example ?? t.notePh} help={sub ?? t.statusSub} maxLength={LIMITS.note} autoComplete="off" onChange={(x) => setNote(x.target.value)} />
      <Button fullWidth variant="secondary" className={styles.save} disabled={!dirty || busy} onClick={() => void send('note', { text: note ?? '' }, t.noteSaved)}>
        {t.saveNote}
      </Button>
    </section>
  );
}
