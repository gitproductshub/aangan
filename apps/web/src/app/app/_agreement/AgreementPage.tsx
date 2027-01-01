'use client';

import { isReason, LIMITS } from '@aangan/validation';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type ReactNode, useCallback, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '../../../components/Button';
import { Badge } from '../../../components/Chip';
import { EmptyState } from '../../../components/EmptyState';
import { Icon, ICON } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { PropertyLook } from '../../../components/property/PropertyLook';
import { TextArea } from '../../../components/TextArea';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { dateText } from '../../../lib/date';
import { initials } from '../../../lib/panel-nav';
import { endUnfinished } from '../../../lib/unfinished';
import { TICK } from '../_admin/ControlTable';
import { DialogFrame } from '../_admin/DialogFrame';
import { STOP } from '../_admin/MembersTop';
import { useRefresh } from '../_admin/useRefresh';
import { PhoneLinks, WHATSAPP } from '../_enquiry/ContactLinks';
import { ClaimsCard } from '../_customers/ClaimsCard';
import enquiry from '../_enquiry/Enquiry.module.css';
import find from '../_find/Find.module.css';
import help from '../_help/Help.module.css';
import { useMember } from '../member-context';
import property from '../_property/Property.module.css';
import { sizeText } from '../_property/property-types';
import { Act, PropertyView } from '../_property/PropertyView';
import { REDO } from '../_property/StillThere';
import { DealsCard } from '../_sales/DealsCard';
import { SellerCustomers } from '../_sales/SellerCustomers';
import dialog from '../Settings.module.css';
import styles from './Agreement.module.css';
import { ProjectView } from '../_projects/ProjectView';
import { SharedUnits } from './SharedUnits';
import { AboutPicture } from './AboutPicture';
import { aboutOf, type AgreementFull, agreementWrong, companyWord, type Mark, nowText, ofBrokers, STATE_TONE, type Terms, type Ticks, unitsOf } from './agreement-types';
import { AgreementSheet } from './AgreementSheet';
import { Marks } from './Marks';
import { Story } from './Story';
import { AanganLine, SureCard } from './SureCard';
import { TermList } from './TermList';
import { type Draft, TermsForm, termsFrom } from './TermsForm';

type Asking = 'accept' | 'change' | 'reject' | 'withdraw' | 'end';

/** One agreement (V4-4 "Agreement window"): how it stands and what can be answered, the property, the terms, Aangan's line, what happened. */
export function AgreementPage({ id }: { id: string }) {
  const { messages, locale } = usePreferences();
  const t = messages.agreement;
  const router = useRouter();
  const toast = useToast();
  /** Demo or plan over: he reads, says no and ends; a new yes needs a plan (V5-22). */
  const shut = useMember().status === 'DEMO_EXPIRED';
  const [a, setAgreement] = useState<AgreementFull | null>(null);
  const [failed, setFailed] = useState<'gone' | 'load' | null>(null);
  const [asking, setAsking] = useState<Asking | null>(null);
  /** Read on the screen when the card was opened: a newer version is never accepted by mistake. */
  const [seen, setSeen] = useState(0);
  const load = useCallback(async () => {
    const res = await api<AgreementFull>(`/agreements/${id}`);
    setFailed(res.ok ? null : res.status === 404 || res.status === 400 ? 'gone' : 'load');
    if (res.ok) setAgreement(res.data);
  }, [id]);
  useRefresh(load);

  if (failed === 'gone')
    return (
      <EmptyState
        title={t.gone}
        sub={t.goneSub}
        action={
          <Link href="/app/agreements" className={find.goFind}>
            {t.pages.agreements[0]}
          </Link>
        }
      />
    );
  if (!a) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={4} label={messages.common.loading} />;

  const { purpose } = a.property;
  const newest = a.versions[0]?.terms ?? null;
  const agreed = a.versions.find((v) => v.no === a.agreedNo)?.terms ?? null;
  const [title, sub] = nowText(a, purpose, messages);
  const myTurn = a.turn === 'ME';
  const active = a.state === 'ACTIVE';
  const broker = a.kind !== 'FOR_OWNER';
  /** Between two brokers. */
  const both = ofBrokers(a.kind);
  /** Of a builder (Phase 6.6) or a developer (Phase 7.10). */
  const project = a.kind === 'PROJECT';
  const developer = a.property.project?.developer === true;
  /** The work on his project, to a vendor (Phase 6.8). */
  const work = a.kind === 'WORK';
  /** What stands in the network is fixed: nobody bargains (V3-9); a project for all brokers too. */
  const fixed = a.kind === 'NETWORK' || a.offered;
  const open = (what: Asking) => {
    setSeen(a.no);
    setAsking(what);
  };
  const act = async (what: string, body: object, done: string): Promise<string | null> => {
    const res = await api(`/agreements/${id}/${what}`, { method: 'POST', body });
    if (!res.ok) {
      void load();
      return res.error.code ?? 'FAIL';
    }
    toast(done);
    setAsking(null);
    void load();
    return null;
  };
  const accept = async (ticks: Ticks): Promise<string | null> => {
    const res = await api<{ sent: 'WAITING' | 'LIVE' | null; listingId: string | null }>(`/agreements/${id}/accept`, { method: 'POST', body: { no: seen, ticks } });
    if (!res.ok) {
      void load();
      return res.error.code ?? 'FAIL';
    }
    const { sent, listingId } = res.data;
    toast(listingId ? t.done[sent ?? 'draft'] : t.done.accepted);
    if (listingId) {
      await endUnfinished();
      router.push(`/app/listings/${listingId}`);
      return null;
    }
    setAsking(null);
    void load();
    return null;
  };
  const mark = async (what: Mark): Promise<string | null> => {
    const wrong = await act('mark', { what }, t.b2b.marks.done);
    return wrong === null ? null : agreementWrong(wrong, t.wrong);
  };
  const { what, price } = aboutOf(a, messages, locale);
  const wish = a.kind === 'NEED';
  const sheet = <AgreementSheet agreement={a} />;
  const terms = (heading: string, list: Terms) => (
    <section className={`${property.card} ${property.part}`}>
      <h3 className={property.partTitle}>{heading}</h3>
      <TermList terms={list} kind={a.kind} />
    </section>
  );
  return (
    <div className={styles.page}>
      <div className={styles.first}>
        <section className={`${property.card} ${property.part}`} aria-label={title}>
          <div className={styles.top}>
            <Badge tone={myTurn ? 'warn' : STATE_TONE[a.state]}>{myTurn ? t.yourTurn : t.states[a.state]}</Badge>
            <span>{a.number}</span>
          </div>
          <h2 className={styles.title}>{title}</h2>
          <p className={property.nowText}>{sub}</p>
          <div className={property.acts}>
            {myTurn ? (
              <>
                {shut ? null : <Act icon={TICK} text={t.accept} first onClick={() => open('accept')} />}
                {broker && !fixed && !shut ? <Act icon={REDO} text={t.change} onClick={() => open('change')} /> : null}
                <Act icon={ICON.close} text={t.reject} onClick={() => open('reject')} />
              </>
            ) : null}
            {(both || project || work) && a.mine && a.turn === 'OTHER' && !active ? (
              // Only the number and the link: what it is about opens after the login (V3-10).
              <a className={`${property.act} ${property.first}`} href={`https://wa.me/?text=${encodeURIComponent(fill(t.b2b.message, { n: a.number, l: `${window.location.origin}/app/agreements/${a.id}` }))}`} target="_blank" rel="noopener noreferrer">
                <Icon path={WHATSAPP} size={19} strokeWidth={1.8} />
                {t.help.whatsapp}
              </a>
            ) : null}
            {a.turn === 'OTHER' ? <Act icon={REDO} text={t.withdraw} onClick={() => open('withdraw')} /> : null}
            {active && a.turn === null && !fixed && !shut ? <Act icon={REDO} text={t.changeTerms} onClick={() => open('change')} /> : null}
            {active ? <Act icon={STOP} text={t.end} red onClick={() => open('end')} /> : null}
            {a.listingId && !shut ? (
              <Link href={`/app/listings/${a.listingId}`} className={property.act}>
                {t.openMine}
                <Icon path={ICON.chevronRight} size={18} strokeWidth={2.2} />
              </Link>
            ) : null}
            {a.projectId && !shut ? (
              <Link href={`/app/projects/${a.projectId}`} className={property.act}>
                {t.share.open}
                <Icon path={ICON.chevronRight} size={18} strokeWidth={2.2} />
              </Link>
            ) : null}
            {a.customer && !shut ? (
              <Link href={`/app/customers/${a.customer.id}`} className={property.act}>
                <span className={styles.cut}>{fill(t.need.open, { n: a.customer.name })}</span>
                <Icon path={ICON.chevronRight} size={18} strokeWidth={2.2} />
              </Link>
            ) : null}
          </div>
          {shut && (myTurn || active) ? <p className={property.nowText}>{t.needsPlan}</p> : null}
        </section>
        <section className={`${property.card} ${property.part}`}>
          <div className={enquiry.person}>
            <span className={enquiry.face} aria-hidden="true">
              {initials(a.other)}
            </span>
            <div>
              <p className={enquiry.role}>{work ? (a.mine ? t.work.vendor : companyWord(a, t)) : project ? (a.mine ? t.broker : companyWord(a, t)) : both ? t.broker : broker ? (a.mine ? t.broker : t.owner) : a.mine ? t.owner : t.helper}</p>
              <h3 className={enquiry.name}>{a.other}</h3>
              {a.shop ? <p className={enquiry.role}>{a.shop.name}</p> : null}
              <p className={enquiry.role}>{fill(t.sentOn, { d: dateText(a.at) })}</p>
            </div>
          </div>
          {a.shop ? (
            <div className={property.acts}>
              <Link href={`/vendors/${a.shop.id}`} className={property.act} prefetch={false}>
                {t.work.pick.seeShop}
                <Icon path={ICON.chevronRight} size={18} strokeWidth={2.2} />
              </Link>
            </div>
          ) : null}
          {a.phone ? <PhoneLinks phone={a.phone} words={fill(t.toBroker, { n: a.number, w: what })} /> : null}
        </section>
        {/* The work comes before the long list of units. */}
        {project && a.agreedNo !== null && !a.mine ? <SellerCustomers id={a.id} company={a.other} developer={developer} active={active && !shut} /> : null}
        {project && a.agreedNo !== null ? <DealsCard id={a.id} mine={a.mine} developer={developer} other={a.other} active={active} /> : null}
        {a.open ? (
          <PropertyView listing={a.open} narrow />
        ) : a.lent ? (
          <PropertyLook listing={a.lent} panel narrow side={null} />
        ) : a.project ? (
          <>
            {project && !shut ? <SharedUnits id={a.id} /> : null}
            <ProjectView project={a.project} side={null} narrow />
          </>
        ) : (
          <section className={`${property.card} ${styles.glimpse}`} aria-label={project || work ? t.share.glimpse : wish ? t.need.glimpse : t.glimpse}>
            <span className={enquiry.shot}>
              <AboutPicture agreement={a} />
            </span>
            <span className={styles.glimpseText}>
              <b>{what}</b>
              {price ? <span className={enquiry.price}>{price}</span> : null}
              {a.property.size ? <span className={styles.small}>{sizeText(a.property.size, a.property.unit, messages.property)}</span> : null}
              {project && a.property.project ? <span className={styles.small}>{unitsOf(a.property.project.units, t, a.property.project.kinds)}</span> : null}
            </span>
            {a.turn && !active && broker ? <p className={styles.small}>{work ? (a.mine ? t.work.hidden : t.work.opens) : project ? (a.mine ? t.share.hidden : t.share.opens) : wish ? (a.mine ? t.need.hidden : fill(t.need.opens, { n: a.other })) : both ? (a.mine ? t.b2b.hidden : t.b2b.opens) : t.glimpseSub}</p> : null}
          </section>
        )}
      </div>
      <div className={styles.second}>
        {active && a.lent && both ? <ClaimsCard listingId={a.lent.id} /> : null}
        {both && a.agreedNo !== null ? <Marks agreement={a} onMark={mark} /> : null}
        {active && a.turn && newest ? terms(t.termsNew, newest) : null}
        {active && agreed ? terms(a.turn ? t.termsNow : t.terms, agreed) : newest ? terms(t.terms, agreed ?? newest) : null}
        <AanganLine text={a.line[locale]} />
        <Story agreement={a} />
        <Button fullWidth variant="secondary" onClick={() => window.print()}>
          {t.print}
        </Button>
      </div>
      {asking === 'accept' ? (
        <SureCard
          title={broker ? t.sure.accept : t.sure.check}
          sub={broker ? undefined : t.sure.checkSub}
          terms={newest}
          kind={a.kind}
          boxes={[broker ? t.sure.agree : t.sure.right, t.sure.noMoney]}
          button={broker ? t.sure.yes : t.sure.right2}
          send={accept}
          onClose={() => setAsking(null)}
        />
      ) : null}
      {asking === 'change' && a.terms ? <ChangeCard agreement={a} start={a.terms} send={(next, ticks) => act('counter', { no: seen, terms: next, ticks }, t.done.countered)} onClose={() => setAsking(null)} /> : null}
      {asking === 'reject' ? <NoteCard title={t.noAsk.title} sub={fill(t.noAsk.sub, { n: a.other })} label={t.noAsk.note} button={t.reject} send={(note) => act('reject', { no: seen, ...(note && { note }) }, t.done.rejected)} onClose={() => setAsking(null)} /> : null}
      {asking === 'end' ? <NoteCard needed title={t.endAsk.title} sub={fill(work ? t.work.endSub : project ? t.share.endSub : wish ? t.need.endSub : both ? t.b2b.endSub : t.endAsk.sub, { n: a.mine ? a.other : a.me })} label={t.endAsk.note} button={t.end} send={(reason) => act('end', { reason }, t.done.ended)} onClose={() => setAsking(null)} /> : null}
      {asking === 'withdraw' ? <NoteCard title={t.backAsk.title} sub={fill(t.backAsk.sub, { n: a.other })} button={t.withdraw} send={() => act('withdraw', { no: seen }, t.done.withdrawn)} onClose={() => setAsking(null)} /> : null}
      {/* The same record beside the app: the only thing a printer gets (Help.module.css). */}
      {typeof document === 'undefined' ? null : createPortal(<div className={help.printed}>{sheet}</div>, document.body)}
    </div>
  );
}

/** No, take back, or end: with a reason where it is needed. */
function NoteCard({ title, sub, label, button, needed = false, send, onClose }: { title: string; sub: string; label?: string; button: string; needed?: boolean; send: (note: string) => Promise<string | null>; onClose: () => void }) {
  const messages = usePreferences().messages;
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const text = note.trim();
  const ready = (text === '' && !needed) || isReason(text);
  const go = async () => {
    setBusy(true);
    setError(null);
    const wrong = await send(text);
    if (wrong === null) return;
    setBusy(false);
    setError(agreementWrong(wrong, messages.agreement.wrong));
  };
  return (
    <DialogFrame title={title} danger busy={busy} error={error} onClose={onClose}>
      <p className={property.askText}>{sub}</p>
      {label ? <TextArea label={label} rows={3} style={{ minHeight: 88 }} value={note} maxLength={LIMITS.reason} autoComplete="off" onChange={(e) => setNote(e.target.value)} /> : null}
      <div className={dialog.actions}>
        <button type="button" data-first className={dialog.cancel} disabled={busy} onClick={onClose}>
          {messages.common.cancel}
        </button>
        <button type="button" className={dialog.delete} data-ready={ready} disabled={busy || !ready} aria-busy={busy} onClick={() => void go()}>
          {button}
        </button>
      </div>
    </DialogFrame>
  );
}

/** Other terms: filled in first, then the same last look as at sending. */
function ChangeCard({ agreement: a, start, send, onClose }: { agreement: AgreementFull; start: Terms; send: (terms: Terms, ticks: Ticks) => Promise<string | null>; onClose: () => void }): ReactNode {
  const t = usePreferences().messages.agreement;
  const { purpose } = a.property;
  const [draft, setDraft] = useState<Draft>({ ...start, words: start.words ?? '' });
  const [sure, setSure] = useState(false);
  const terms = termsFrom(draft, a.kind, purpose);
  const same = terms !== null && (Object.keys(start) as (keyof Terms)[]).every((key) => terms[key] === start[key]);
  if (sure && terms) return <SureCard title={t.sure.send} terms={terms} kind={a.kind} boxes={[t.sure.read, t.sure.money]} button={t.sure.go} send={(ticks) => send(terms, ticks)} onClose={() => setSure(false)} />;
  return (
    <DialogFrame title={t.change} busy={false} error={null} onClose={onClose}>
      <div className={styles.inCard}>
        <TermsForm kind={a.kind} purpose={purpose} value={draft} onChange={setDraft} />
      </div>
      <Button fullWidth disabled={!terms || same} onClick={() => setSure(true)}>
        {t.form.next}
      </Button>
    </DialogFrame>
  );
}
