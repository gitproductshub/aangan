'use client';

import { ENQUIRY_STATES, type EnquiryState, isVisitTime, LIMITS } from '@aangan/validation';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Badge } from '../../../components/Chip';
import { EmptyState } from '../../../components/EmptyState';
import { Icon, ICON } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { OptionGroup } from '../../../components/OptionGroup';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { TextArea } from '../../../components/TextArea';
import { Button } from '../../../components/Button';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { dateText, indiaTime, weekdayName } from '../../../lib/date';
import { REFRESH_EVENT } from '../../../lib/live';
import { ADD_ICON, initials } from '../../../lib/panel-nav';
import { TICK } from '../_admin/ControlTable';
import { DialogFrame } from '../_admin/DialogFrame';
import { useRefresh } from '../_admin/useRefresh';
import { PHONE, PhoneLinks } from '../_enquiry/ContactLinks';
import enquiry from '../_enquiry/Enquiry.module.css';
import { visitText, whatOf } from '../_enquiry/enquiry-types';
import find from '../_find/Find.module.css';
import { CustomerDeals } from '../_deals/CustomerDeals';
import { AskCard } from '../_property/AskCard';
import property from '../_property/Property.module.css';
import { Act } from '../_property/PropertyView';
import { CallDialog } from './CallDialog';
import { BOOK_VISIT_TONE, bookWrong, budgetOf, callText, type CustomerFull, wantsOf } from './customer-types';
import { CustomerBrokers } from './CustomerBrokers';
import { CustomerForm } from './CustomerForm';
import styles from './Customers.module.css';
import { PlanDialog } from './PlanDialog';

const EDIT = 'M4 20h4L18.5 9.5a2.8 2.8 0 0 0-4-4L4 16v4M13.5 6.5l4 4';

/** Reads one customer; what is shown of him is up to the page. */
function useCustomer(id: string) {
  const [customer, setCustomer] = useState<CustomerFull | null>(null);
  const [failed, setFailed] = useState<'gone' | 'load' | null>(null);
  const load = useCallback(async () => {
    const res = await api<CustomerFull>(`/broker/customers/${id}`);
    setFailed(res.ok ? null : res.status === 404 || res.status === 400 ? 'gone' : 'load');
    if (res.ok) setCustomer(res.data);
  }, [id]);
  return { customer, failed, load };
}
function NotThere({ failed, onRetry }: { failed: 'gone' | 'load' | null; onRetry: () => void }) {
  const { messages } = usePreferences();
  if (failed === 'gone')
    return (
      <EmptyState
        title={messages.book.gone}
        action={
          <Link href="/app/customers" className={find.goFind}>
            {messages.panel.title.customers}
          </Link>
        }
      />
    );
  return failed ? <LoadFailed onRetry={onRetry} /> : <SkeletonList rows={4} label={messages.common.loading} />;
}

export function EditCustomer({ id }: { id: string }) {
  const { customer, failed, load } = useCustomer(id);
  // Read once: a form that is being filled in never changes by itself.
  useEffect(() => void load(), [load]);
  return customer ? <CustomerForm customer={customer} /> : <NotThere failed={failed} onRetry={() => void load()} />;
}

/** One customer: call or write to him, when again, the visits, how far he is, and what was said. */
export function CustomerPage({ id, plan = false }: { id: string; /** "Site visit" of the Plus: go straight on. */ plan?: boolean }) {
  const { messages, locale } = usePreferences();
  const t = messages.book;
  const router = useRouter();
  const toast = useToast();
  const { customer: c, failed, load } = useCustomer(id);
  useRefresh(load);
  const [reply, setReply] = useState<string | null>(null);
  const loadReply = useCallback(async () => {
    const res = await api<{ text: string | null }>('/enquiries/auto-reply');
    if (res.ok) setReply(res.data.text);
  }, []);
  useRefresh(loadReply);
  const [asking, setAsking] = useState<'called' | 'remind' | 'visit' | 'delete' | null>(plan ? 'visit' : null);
  const [busy, setBusy] = useState(false);

  if (!c || failed === 'gone') return <NotThere failed={failed} onRetry={() => void load()} />;
  const done = async (text: string) => {
    setAsking(null);
    toast(text);
    // The number at the menu too.
    window.dispatchEvent(new Event(REFRESH_EVENT));
    await load();
  };
  const send = async (path: string, body: object, text: string) => {
    setBusy(true);
    const res = await api(`/broker/customers/${id}/${path}`, { method: 'POST', body });
    setBusy(false);
    if (res.ok) await done(text);
    else toast(bookWrong(res.error.code, t.wrong));
  };
  const remove = async (): Promise<string | null> => {
    const res = await api(`/broker/customers/${id}/remove`, { method: 'POST', body: {} });
    if (!res.ok) return bookWrong(res.error.code, t.wrong);
    setAsking(null);
    router.replace('/app/customers');
    toast(t.deleted, () => {
      void api(`/broker/customers/${id}/restore`, { method: 'POST', body: {} }).then((back) => {
        toast(back.ok ? messages.common.undone : bookWrong(back.error.code, t.wrong));
        window.dispatchEvent(new Event(REFRESH_EVENT));
      });
    });
    return null;
  };
  const call = c.callAt ? callText(c.callAt, t) : null;
  const ahead = c.visits.filter((v) => v.state === 'PLANNED').sort((a, b) => a.at.localeCompare(b.at));
  const before = c.visits.filter((v) => v.state !== 'PLANNED');
  const next = ahead.find((v) => Date.parse(v.at) > Date.now());
  const placeOf = (v: CustomerFull['visits'][number]) => (v.property ? whatOf(v.property, messages, locale) : (v.place ?? t.placeGone));
  // Already written in WhatsApp: the next visit, else the greeting with his ready words.
  const words = next ? fill(t.waVisit, { n: c.name, d: visitText(next.at), w: placeOf(next) }) : [fill(t.waHello, { n: c.name }), reply].filter(Boolean).join(' ');
  const facts = [
    [t.wants, wantsOf(c, messages, locale)],
    [t.budget, budgetOf(c, messages)],
    [t.since, dateText(c.at)],
  ] as const;
  return (
    <div className={enquiry.one}>
      <div className={enquiry.column}>
        <section className={`${property.card} ${property.part}`} aria-label={t.customer}>
          <div className={enquiry.person}>
            <span className={enquiry.face} aria-hidden="true">
              {initials(c.name)}
            </span>
            <div className={styles.who}>
              <h2 className={enquiry.name}>{c.name}</h2>
              <p className={enquiry.role}>{t.onlyYou}</p>
            </div>
            <Link href={`/app/customers/${id}/edit`} className={styles.edit} aria-label={t.change}>
              <Icon path={EDIT} size={18} strokeWidth={1.9} />
            </Link>
          </div>
          {c.phone ? <PhoneLinks phone={`+91${c.phone}`} words={words} /> : <p className={enquiry.quiet}>{t.noPhoneLong}</p>}
          {c.enquiryId ? (
            <Link href={`/app/enquiries/${c.enquiryId}`} className={styles.kept}>
              {t.fromAangan}
            </Link>
          ) : null}
          <dl className={styles.facts}>
            {facts.map(([label, value]) =>
              value ? (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ) : null,
            )}
          </dl>
        </section>
        <section className={`${property.card} ${property.part}`} aria-label={t.nextCall}>
          <h3 className={property.partTitle}>{t.nextCall}</h3>
          {c.callAt && call ? (
            <p className={`${enquiry.when} ${call.tone === 'off' ? enquiry.fixed : ''}`}>
              <small>{call.tone === 'bad' ? call.text : weekdayName(indiaTime(c.callAt).day, locale, 'long')}</small>
              <b>{visitText(c.callAt)}</b>
              {c.callAbout ? <span className={styles.about}>{c.callAbout}</span> : null}
            </p>
          ) : (
            <p className={property.nowText}>{t.noCall}</p>
          )}
          <div className={property.acts}>
            <Act icon={PHONE} text={t.called} first onClick={() => setAsking('called')} />
            <Act icon={ADD_ICON.visit} text={c.callAt ? t.otherTime : t.remind} onClick={() => setAsking('remind')} />
            {c.callAt ? <Act icon={ICON.close} text={t.noRemind} disabled={busy} onClick={() => void send('call', { at: null, about: null, note: null, called: false }, t.saved)} /> : null}
          </div>
        </section>
        <section className={`${property.card} ${property.part}`} aria-label={t.visits}>
          <h3 className={property.partTitle}>{t.visits}</h3>
          {c.visits.length === 0 ? <p className={property.nowText}>{t.noVisits}</p> : null}
          <ul className={styles.visits}>
            {[...ahead, ...before].map((v) => (
              <li key={v.id}>
                <div className={styles.visitTop}>
                  <b>{visitText(v.at)}</b>
                  <Badge tone={BOOK_VISIT_TONE[v.state]}>{t.visitState[v.state]}</Badge>
                </div>
                {v.property ? (
                  <Link href={v.property.mine ? `/app/listings/${v.property.id}` : `/app/find/${v.property.id}`} className={styles.visitPlace}>
                    {placeOf(v)}
                  </Link>
                ) : (
                  <p className={styles.visitPlace}>{placeOf(v)}</p>
                )}
                {v.state === 'PLANNED' ? (
                  <div className={property.acts}>
                    <Act icon={TICK} text={t.shown} disabled={busy} onClick={() => void send(`visits/${v.id}`, { state: 'DONE' }, t.saved)} />
                    <Act icon={ICON.close} text={messages.enquiry.visit.callOff} red disabled={busy} onClick={() => void send(`visits/${v.id}`, { state: 'OFF' }, t.saved)} />
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
          <div className={property.acts}>
            <Act icon={ADD_ICON.visit} text={t.plan} first={c.visits.length === 0} onClick={() => setAsking('visit')} />
          </div>
        </section>
      </div>
      <div className={enquiry.column}>
        <section className={`${property.card} ${property.part}`} aria-busy={busy}>
          <h3 className={property.partTitle}>{messages.enquiry.status}</h3>
          <div className={styles.how}>
            <OptionGroup label={messages.enquiry.status} value={c.status} options={ENQUIRY_STATES.map((s) => ({ value: s, label: messages.enquiry.states[s] }))} onChange={(status: EnquiryState) => void send('status', { status }, messages.settings.saved)} />
          </div>
        </section>
        <CustomerDeals id={id} />
        <CustomerBrokers customer={c} />
        <Notes customer={c} onDone={done} />
        <Act icon={ICON.close} text={t.delete} red onClick={() => setAsking('delete')} />
      </div>
      {asking === 'called' || asking === 'remind' ? <CallDialog customer={c} called={asking === 'called'} onClose={() => setAsking(null)} onDone={() => void done(asking === 'called' ? t.saved : t.reminded)} /> : null}
      {asking === 'visit' ? <PlanDialog id={id} ok={isVisitTime} onClose={() => setAsking(null)} onDone={() => void done(t.planned)} /> : null}
      {asking === 'delete' ? <AskCard danger title={t.deleteAsk} sub={fill(t.deleteSub, { n: c.name })} button={t.delete} yes={remove} onClose={() => setAsking(null)} /> : null}
    </div>
  );
}

/** What was said, the newest first; a new line on top, a tap changes an old one. */
function Notes({ customer: c, onDone }: { customer: CustomerFull; onDone: (text: string) => Promise<void> }) {
  const { messages } = usePreferences();
  const t = messages.book;
  const [open, setOpen] = useState<{ id: string | null; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const close = () => {
    setOpen(null);
    setError(null);
  };
  const save = async () => {
    if (!open) return;
    setBusy(true);
    const res = await api(`/broker/customers/${c.id}/notes${open.id ? `/${open.id}` : ''}`, { method: 'POST', body: { text: open.text } });
    setBusy(false);
    if (!res.ok) return setError(bookWrong(res.error.code, t.wrong));
    close();
    await onDone(messages.enquiry.noteSaved);
  };
  const was = c.notes.find((n) => n.id === open?.id)?.text ?? '';
  return (
    <section className={`${property.card} ${property.part}`} aria-label={t.notes}>
      <div className={styles.notesHead}>
        <h3 className={property.partTitle}>{t.notes}</h3>
        <Button size="sm" variant="outline" onClick={() => setOpen({ id: null, text: '' })}>
          {t.noteAdd}
        </Button>
      </div>
      {c.notes.length === 0 ? <p className={property.nowText}>{t.noNotes}</p> : null}
      <ul className={styles.notes}>
        {c.notes.map((n) => (
          <li key={n.id}>
            <button type="button" className={styles.note} aria-label={`${t.noteChange}: ${n.text}`} onClick={() => setOpen({ id: n.id, text: n.text })}>
              <small>{dateText(n.at)}</small>
              {n.text}
            </button>
          </li>
        ))}
      </ul>
      {open ? (
        <DialogFrame title={open.id ? t.noteChange : t.noteAdd} busy={busy} error={error} onClose={close}>
          <TextArea label={t.note} rows={4} data-first value={open.text} placeholder={messages.enquiry.notePh} maxLength={LIMITS.note} autoComplete="off" onChange={(e) => setOpen({ ...open, text: e.target.value })} />
          <Button fullWidth disabled={busy || open.text.trim() === '' || open.text.trim() === was} aria-busy={busy} onClick={() => void save()}>
            {messages.listings.limitSave}
          </Button>
        </DialogFrame>
      ) : null}
    </section>
  );
}
