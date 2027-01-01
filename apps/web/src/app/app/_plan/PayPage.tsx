'use client';

import { isUtr } from '@aangan/validation';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '../../../components/Button';
import { Icon } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { OneLine } from '../../../components/OneLine';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { TextField } from '../../../components/TextField';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { dateText } from '../../../lib/date';
import { rupees } from '../../../lib/money';
import { smallPhoto } from '../../../lib/shrink';
import { useUnfinished } from '../../../lib/unfinished';
import { upload } from '../../../lib/upload';
import { DialogFrame } from '../_admin/DialogFrame';
import { TICK } from '../_admin/ControlTable';
import { COMPANY } from '../_admin/payment-types';
import { useRefresh } from '../_admin/useRefresh';
import help from '../_help/Help.module.css';
import { useMember } from '../member-context';
import property from '../_property/Property.module.css';
import { HelpLink } from '../StateScreen';
import { BillCard } from './BillCard';
import { boughtText, longText, momentText, type MyBillFull, payWrong } from './pay-types';
import styles from './Pay.module.css';
import { useAskAgain } from './useAskAgain';

const CLOCK = 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M12 7v5l3 3';
const CROSS = 'M6 6l12 12M18 6L6 18';
const COPY = 'M9 9h10v11H9zM5 15V4h10';
const PICTURE = 'M4 5h16v14H4zM4 16l5-5l4 4l2-2l5 5M15 9h.01';
const SAFE = 'M12 3l8 3v6c0 5-3.5 8-8 9c-4.5-1-8-4-8-9V6zM9 12l2 2l4-4';

/** The words of this bill: those of a plan, or of a paid place (Phase 11.9). */
function useBillWords({ what }: Pick<MyBillFull, 'what'>) {
  const { messages } = usePreferences();
  const { pay, promote, paySet } = messages;
  const { companyEnd, for: about, to, utrOn, ...place } = promote.bill;
  const t = { ...pay, ...(what && { ...place, plan: about, toPlan: to, companySteps: [...pay.companySteps.slice(0, -1), companyEnd] }) };
  return { t, utrOn: what ? utrOn : paySet.utrOn, back: what ? '/app/promote' : '/app/plan' };
}

/** The bill of a plan or of a paid place (V5-17/18; Phase 11.4): pay by UPI, then the number of the payment; it runs at once for 24 hours. */
export function PayPage({ id }: { id: string }) {
  const { messages } = usePreferences();
  const t = messages.pay;
  const [bill, setBill] = useState<MyBillFull | null>(null);
  const [failed, setFailed] = useState<'gone' | 'net' | null>(null);
  const load = useCallback(async () => {
    const res = await api<MyBillFull>(`/my-bills/${id}`);
    if (res.ok) setBill(res.data);
    setFailed(res.ok ? null : res.status === 404 || res.status === 400 ? 'gone' : 'net');
  }, [id]);
  useRefresh(load);
  if (failed === 'gone') return <Over icon={CROSS} tone="off" title={t.gone} sub={t.closedSub} />;
  if (!bill) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={4} label={messages.common.loading} />;
  // Nobody pays for what is sold, hidden or full meanwhile.
  if (bill.state === 'NEW' && bill.gone) return <Over icon={CROSS} tone="off" what={bill.what} title={messages.promote.bill.gone} sub={messages.promote.bill.goneSub} />;
  return bill.state === 'NEW' ? <Pay bill={bill} reload={load} /> : <Sent bill={bill} reload={load} />;
}

function Pay({ bill, reload }: { bill: MyBillFull; reload: () => Promise<void> }) {
  const { messages, locale } = usePreferences();
  const { t, utrOn, back } = useBillWords(bill);
  const { role } = useMember();
  const toast = useToast();
  const [utr, setUtr] = useState('');
  const [left, setLeft] = useState(false);
  const [where, setWhere] = useState(false);
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);
  useUnfinished(utr.length > 0, 'page');
  const pay = bill.pay && 'link' in bill.pay ? bill.pay : null;
  const company = bill.pay && 'company' in bill.pay ? bill.pay : null;
  const send = async () => {
    setBusy(true);
    setWrong(null);
    const res = await api(`/my-bills/${bill.id}/sent`, { method: 'POST', body: { utr } });
    if (res.ok) {
      await reload();
      return window.scrollTo({ top: 0 });
    }
    setBusy(false);
    setWrong(payWrong(t, res.error.code));
  };
  const copy = () => void navigator.clipboard.writeText(pay?.id ?? '').then(() => toast(t.copied), () => toast(t.noCopy));
  return (
    <div className={styles.page}>
      <section className={`${property.card} ${property.part}`} aria-label={t.pay}>
        <div className={styles.amount}>
          <p>
            <span>
              {bill.what ? boughtText(messages, bill, locale) : `${messages.panel.role[role]} ${bill.name[locale]}`} · {longText(t, bill.days, locale)}
            </span>
            <b>{rupees(bill.paise / 100)}</b>
          </p>
          <span>{bill.number}</span>
        </div>
        <p className={styles.starts}>{bill.starts ? fill(t.startsOn, { d: dateText(bill.starts) }) : bill.trusted || company ? t.startsNow : t.startsSeen}</p>
        {pay ? (
          <>
            <div className={styles.qr}>
              <img alt={messages.paySet.qrAlt} src={`data:image/svg+xml;utf8,${encodeURIComponent(pay.qr)}`} />
            </div>
            <p className={styles.payTo}>
              {fill(messages.paySet.payTo, { id: pay.id })}
              <button type="button" aria-label={t.copy} onClick={copy}>
                <Icon path={COPY} size={18} strokeWidth={1.9} />
              </button>
            </p>
            <a className={styles.payButton} href={pay.link}>
              {messages.paySet.payInApp}
            </a>
            <p className={styles.how} data-on="phone">
              {t.tap}
            </p>
            <p className={styles.how} data-on="computer">
              {t.scan}
            </p>
          </>
        ) : company ? (
          <AtCompany id={bill.id} name={COMPANY[company.company]} started={company.started} amount={rupees(bill.paise / 100)} reload={reload} />
        ) : (
          <>
            <p className={property.nowText}>{t.soon}</p>
            <Link href={back} className={styles.toPlan}>
              {t.toPlan}
            </Link>
          </>
        )}
      </section>
      {pay ? (
        <form
          className={`${property.card} ${property.part} ${styles.form}`}
          aria-label={t.number}
          onSubmit={(e) => {
            e.preventDefault();
            if (isUtr(utr) && !busy) void send();
          }}
        >
          <h2 className={property.partTitle}>{t.number}</h2>
          <UtrField value={utr} onChange={setUtr} left={left} onLeave={() => setLeft(true)} />
          <button type="button" className={styles.where} aria-expanded={where} onClick={() => setWhere(!where)}>
            <span aria-hidden="true">?</span>
            {t.where}
          </button>
          {where ? <p className={styles.whereText}>{t.whereSub}</p> : null}
          <Screenshot bill={bill} reload={reload} />
          {wrong ? <OneLine className={styles.wrong}>{wrong}</OneLine> : null}
          <Button type="submit" fullWidth disabled={!isUtr(utr) || busy} aria-busy={busy}>
            {t.sent}
          </Button>
          <p className={styles.runs}>{bill.trusted ? utrOn : t.startsSeen}</p>
          <p className={styles.safe}>
            <Icon path={SAFE} size={18} strokeWidth={1.9} />
            {t.safe}
          </p>
        </form>
      ) : company ? (
        <section className={`${property.card} ${property.part}`} aria-label={t.companyHow}>
          <h2 className={property.partTitle}>{t.companyHow}</h2>
          <ol className={help.steps}>
            {t.companySteps.map((step) => (
              <li key={step}>{fill(step, { name: COMPANY[company.company] })}</li>
            ))}
          </ol>
        </section>
      ) : null}
    </div>
  );
}

/** On the page of Razorpay or Cashfree (V5-17; Phase 11.6). What he does there Aangan never sees; whether it is paid, the company says to the server. */
function AtCompany({ id, name, started, amount, reload }: { id: string; name: string; started: boolean; amount: string; reload: () => Promise<void> }) {
  const t = usePreferences().messages.pay;
  const [back, setBack] = useState(useSearchParams().get('back') === '1');
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);
  const ask = useCallback(async () => {
    await api(`/my-bills/${id}/look`, { method: 'POST' });
    await reload();
    // Paid: this card is gone then.
    return false;
  }, [id, reload]);
  useAskAgain(back, ask, useCallback(() => setBack(false), []));
  useEffect(() => {
    // Back from there with the button of the browser: the page stands as he left it.
    const again = (e: PageTransitionEvent) => {
      if (!e.persisted) return;
      setBusy(false);
      setBack(true);
    };
    window.addEventListener('pageshow', again);
    return () => window.removeEventListener('pageshow', again);
  }, []);
  const go = async () => {
    setBusy(true);
    setWrong(null);
    const res = await api<{ url: string }>(`/my-bills/${id}/page`, { method: 'POST' });
    if (res.ok) return window.location.assign(res.data.url);
    setBusy(false);
    setWrong(payWrong(t, res.error.code));
  };
  return (
    <div className={styles.company}>
      {back ? (
        <p className={styles.asking} role="status">
          <Icon path={CLOCK} size={20} strokeWidth={1.9} />
          {fill(t.asking, { name })}
        </p>
      ) : null}
      {wrong ? <OneLine className={styles.wrong}>{wrong}</OneLine> : null}
      <Button fullWidth disabled={busy} aria-busy={busy} variant={back ? 'outline' : 'primary'} onClick={() => void go()}>
        {started ? t.goOn : fill(t.payAmount, { a: amount })}
      </Button>
      <p className={styles.safe}>
        <Icon path={SAFE} size={18} strokeWidth={1.9} />
        {t.safeCompany}
      </p>
    </div>
  );
}

/** Only digits can be typed, never a 13th. */
function UtrField({ value, onChange, left, onLeave }: { value: string; onChange: (utr: string) => void; left: boolean; onLeave: () => void }) {
  const t = usePreferences().messages.pay;
  return (
    <TextField
      label={t.utr}
      star
      inputMode="numeric"
      autoComplete="off"
      placeholder="412345678901"
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 12))}
      onBlur={onLeave}
      help={value.length > 0 && value.length < 12 ? `${value.length} / 12` : t.utrHint}
      error={(left && value.length > 0) || value.length === 12 ? (isUtr(value) ? undefined : t.utrWrong) : undefined}
    />
  );
}

function Screenshot({ bill, reload }: { bill: MyBillFull; reload: () => Promise<void> }) {
  const t = usePreferences().messages.pay;
  const box = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const send = async (file: Blob) => {
    setBusy(true);
    setWrong(null);
    const res = await upload(`/my-bills/${bill.id}/photo`, await smallPhoto(file), () => undefined);
    if (res.ok) {
      setRound(round + 1);
      await reload();
    } else setWrong(payWrong(t, res.error.code));
    setBusy(false);
  };
  return (
    <div className={styles.shot}>
      {bill.photo ? (
        <img alt={t.photoHas} src={`/api/v1/my-bills/${bill.id}/photo/small?n=${round}`} />
      ) : (
        <span aria-hidden="true">
          <Icon path={PICTURE} size={22} strokeWidth={1.8} />
        </span>
      )}
      <div>
        <button type="button" disabled={busy} aria-busy={busy} onClick={() => box.current?.click()}>
          {busy ? t.photoWait : bill.photo ? t.photoNext : t.photoAdd}
        </button>
        {wrong ? <OneLine className={styles.wrong}>{wrong}</OneLine> : <p>{t.photoSub}</p>}
      </div>
      <input
        ref={box}
        type="file"
        accept="image/*"
        hidden
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void send(file);
        }}
      />
    </div>
  );
}

/** After the number was sent, or when the bill is over: how it stands, in one card. */
function Sent({ bill, reload }: { bill: MyBillFull; reload: () => Promise<void> }) {
  const { messages, locale } = usePreferences();
  const { t } = useBillWords(bill);
  const [correcting, setCorrecting] = useState(false);
  const words = { p: bill.name[locale], n: bill.days ?? '', t: bill.until ? momentText(bill.until) : '' };
  const runs = bill.state === 'WAITING' && bill.runs;
  const [icon, tone, title, sub] = {
    NEW: [CLOCK, 'warn', '', ''],
    WAITING: runs ? [TICK, 'ok', t.onTitle, t.onSub] : [CLOCK, 'warn', t.laterTitle, bill.trusted ? t.laterSub : t.seenSub],
    EXPIRED: [CLOCK, 'warn', t.lateTitle, t.lateSub],
    PAID: [TICK, 'ok', t.paidTitle, t.paidSub],
    REFUSED: [CROSS, 'bad', t.refusedTitle, t.refusedSub],
    CANCELLED: [CROSS, 'off', t.closedTitle, t.closedSub],
  }[bill.state] as [string, Tone, string, string];
  return (
    <div className={bill.paper ? styles.page : undefined}>
      <Over icon={icon} tone={tone} what={bill.what} title={fill(title, words)} sub={fill(sub, words)}>
        {bill.state === 'REFUSED' && bill.reason ? <p className={styles.reason}>{bill.reason}</p> : null}
        <dl className={styles.facts}>
          <Fact label={t.plan}>
            {boughtText(messages, bill, locale)} · {longText(t, bill.days, locale)}
          </Fact>
          <Fact label={t.amount}>{rupees(bill.paise / 100)}</Fact>
          <Fact label={t.bill}>{bill.number}</Fact>
          {bill.transactionId ? <Fact label={bill.provider === 'UPI' ? t.utr : t.payId}>{bill.transactionId}</Fact> : null}
          {runs && bill.until ? <Fact label={t.until}>{momentText(bill.until)}</Fact> : null}
        </dl>
        {bill.state === 'WAITING' ? (
          <>
            <Button variant="outline" size="md" fullWidth onClick={() => setCorrecting(true)}>
              {t.correct}
            </Button>
            <Screenshot bill={bill} reload={reload} />
          </>
        ) : null}
        {bill.state === 'REFUSED' || bill.state === 'EXPIRED' ? <HelpLink /> : null}
      </Over>
      {bill.paper ? <BillCard bill={bill.paper} /> : null}
      {correcting ? <Correct bill={bill} reload={reload} onClose={() => setCorrecting(false)} /> : null}
    </div>
  );
}
type Tone = 'ok' | 'warn' | 'bad' | 'off';
function Over({ icon, tone, what = null, title, sub, children }: { icon: string; tone: Tone; what?: MyBillFull['what']; title: string; sub: string; children?: ReactNode }) {
  const { t, back } = useBillWords({ what });
  return (
    <section className={`${property.card} ${property.part} ${styles.over}`} aria-label={title}>
      <span className={styles.mark} data-tone={tone} aria-hidden="true">
        <Icon path={icon} size={28} strokeWidth={2.4} />
      </span>
      <h2>{title}</h2>
      <p>{sub}</p>
      {children}
      <Link href={back} className={styles.toPlan}>
        {t.toPlan}
      </Link>
    </section>
  );
}
function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function Correct({ bill, reload, onClose }: { bill: MyBillFull; reload: () => Promise<void>; onClose: () => void }) {
  const { messages } = usePreferences();
  const t = messages.pay;
  const toast = useToast();
  const [utr, setUtr] = useState(bill.transactionId ?? '');
  const [left, setLeft] = useState(false);
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);
  const save = async () => {
    setBusy(true);
    setWrong(null);
    const res = await api(`/my-bills/${bill.id}/sent`, { method: 'POST', body: { utr } });
    if (!res.ok) {
      setBusy(false);
      return setWrong(payWrong(t, res.error.code));
    }
    await reload();
    onClose();
    toast(t.saved);
  };
  return (
    <DialogFrame title={t.correct} busy={busy} error={wrong} onClose={onClose}>
      <p className={property.nowText}>{t.correctSub}</p>
      <UtrField value={utr} onChange={setUtr} left={left} onLeave={() => setLeft(true)} />
      <Button fullWidth disabled={!isUtr(utr) || utr === bill.transactionId || busy} aria-busy={busy} onClick={() => void save()}>
        {t.save}
      </Button>
    </DialogFrame>
  );
}
