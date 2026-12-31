'use client';

import { useSearchParams } from 'next/navigation';
import { useCallback, useState } from 'react';
import { gatewayKeyProblems, isUpiId, isUpiName, LIMITS, PAYMENT_GATEWAYS, PAYMENT_MODES, type PaymentGateway, type PaymentMode } from '@aangan/validation';
import { Button } from '../../../components/Button';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SelectBox } from '../../../components/SelectBox';
import { TextField } from '../../../components/TextField';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { useUnfinished } from '../../../lib/unfinished';
import { COMPANY, type PaymentSettings, type PayMethod } from './payment-types';
import { useAskAgain } from '../_plan/useAskAgain';
import styles from './Payment.module.css';
import { PaymentPreview } from './PaymentPreview';
import { ReasonDialog } from './ReasonDialog';
import { ResetToDefault } from './ResetToDefault';

const NO_KEYS = { id: '', secret: '', webhook: '' };

/** "How should the money come?": UPI with his own ID, or a company with his keys; beside it what a member sees. */
export function PaymentWay({ settings, load }: { settings: PaymentSettings; load: () => Promise<void> }) {
  const { messages } = usePreferences();
  const t = messages.paySet;
  const toast = useToast();
  const { method, upi, sample, keys, defaults } = settings;
  const [from] = useState(useSearchParams().get('tested')?.split('.') ?? []);
  const cameFrom = PAYMENT_GATEWAYS.find((one) => one === from[0]);
  const [byUpi, setByUpi] = useState(method.provider === 'UPI' && !cameFrom);
  const [typed, setTyped] = useState<{ id?: string; name?: string }>({});
  const [company, setCompany] = useState<PaymentGateway>(cameFrom ?? (method.provider === 'UPI' ? 'RAZORPAY' : method.provider));
  const [mode, setMode] = useState<PaymentMode>(PAYMENT_MODES.find((one) => one === from[1]) ?? (method.provider === 'UPI' ? 'TEST' : method.mode));
  const [entered, setEntered] = useState(NO_KEYS);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [asking, setAsking] = useState<'method' | 'keys' | 'test' | null>(null);
  // Back from the page of the company, where he paid the one rupee.
  const [back, setBack] = useState(useSearchParams().get('tested') !== null);

  const id = (typed.id ?? upi.id).trim();
  const name = (typed.name ?? upi.name).trim();
  const upiRight = isUpiId(id) && isUpiName(name);
  const upiNew = id !== upi.id || name !== upi.name;
  const saved = keys.find((k) => k.provider === company && k.mode === mode);
  const typing = Object.values(entered).some((v) => v.trim() !== '');
  const own = { id: entered.id.trim(), secret: entered.secret.trim(), ...(company === 'RAZORPAY' && { webhook: entered.webhook.trim() }) };
  const wrong = typing ? gatewayKeyProblems(company, mode, own) : [];
  const wanted: PayMethod = byUpi ? { provider: 'UPI', mode: 'LIVE' } : { provider: company, mode };
  const other = wanted.provider !== method.provider || wanted.mode !== method.mode;
  const mayGo = byUpi ? upiRight && (upiNew || other) : typing ? wrong.length === 0 : other && saved?.tested === true;
  useUnfinished(byUpi ? upiNew : typing, 'page');

  const ask = useCallback(async () => {
    const res = await api<{ tested: boolean }>('/admin/payment/tested', { method: 'POST', body: { provider: company, mode } });
    if (!res.ok || !res.data.tested) return false;
    setBack(false);
    toast(t.testDone);
    await load();
    return true;
  }, [company, mode, load, toast, t]);
  const over = useCallback(() => setBack(false), []);
  useAskAgain(back && !!cameFrom, ask, over);

  const send = (body: { method?: PayMethod; upi?: { id: string; name: string } }) => api('/admin/payment', { method: 'POST', body });
  const done = () => {
    setAsking(null);
    setTyped({});
    setEntered(NO_KEYS);
    setTouched({});
    void load();
  };
  const nameOf = (m: PayMethod) => (m.provider === 'UPI' ? COMPANY.UPI : `${COMPANY[m.provider]} (${t.modes[m.mode]})`);
  // Where Razorpay sends its messages; Cashfree gets the address with every payment.
  const hook = `${t.hook} ${typeof window === 'undefined' ? '' : window.location.origin}/api/v1/payment-messages/razorpay`;
  const keyField = (field: 'id' | 'secret' | 'webhook', label: string, help?: string) => (
    <TextField
      help={help}
      label={label}
      value={entered[field]}
      type={field === 'id' ? 'text' : 'password'}
      autoComplete={field === 'id' ? 'off' : 'new-password'}
      autoCapitalize="none"
      spellCheck={false}
      maxLength={LIMITS.gatewayKey}
      placeholder={saved ? (field === 'id' ? saved.hint : '••••••••••••') : undefined}
      onChange={(e) => setEntered({ ...entered, [field]: e.target.value })}
      onBlur={() => setTouched({ ...touched, [field]: true })}
      error={typing && touched[field] && wrong.includes(field) ? (field === 'id' ? fill(company === 'RAZORPAY' ? t.keyWrongRazorpay : t.keyWrongCashfree, { mode: t.modes[mode] }) : t.secretWrong) : undefined}
    />
  );
  const choice = (upiOne: boolean, title: string, sub: string, now: string | null) => (
    <button type="button" role="radio" aria-checked={byUpi === upiOne} className={styles.option} onClick={() => setByUpi(upiOne)}>
      <span className={styles.dot} aria-hidden="true" />
      <b>{title}</b>
      <span>{sub}</span>
      {now ? <em className={styles.live}>{now}</em> : null}
    </button>
  );
  return (
    <>
      {sample && method.provider === 'UPI' ? (
        <p className={styles.sample} role="status">
          <b>{t.sampleTitle}</b> {t.sampleLine}
        </p>
      ) : null}
      <div className={styles.grid}>
        <section className={styles.card} aria-label={t.how}>
          <h2>{t.how}</h2>
          <p className={styles.sub}>{t.howSub}</p>
          <div role="radiogroup" aria-label={t.way} className={styles.options}>
            {choice(true, COMPANY.UPI, t.upiSub, method.provider === 'UPI' ? t.now : null)}
            {choice(false, t.gateway, t.gatewaySub, method.provider === 'UPI' ? null : `${t.now}: ${nameOf(method)}`)}
          </div>
          {byUpi ? (
            <div className={styles.fields}>
              <div className={styles.two}>
                <TextField
                  label="UPI ID"
                  value={typed.id ?? upi.id}
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  inputMode="email"
                  maxLength={LIMITS.upiId}
                  onChange={(e) => setTyped({ ...typed, id: e.target.value })}
                  onBlur={() => setTouched({ ...touched, upi: true })}
                  error={touched.upi && !isUpiId(id) ? t.upiWrong : undefined}
                />
                <TextField
                  label={t.name}
                  value={typed.name ?? upi.name}
                  autoComplete="off"
                  maxLength={LIMITS.upiName}
                  onChange={(e) => setTyped({ ...typed, name: e.target.value })}
                  onBlur={() => setTouched({ ...touched, name: true })}
                  error={touched.name && !isUpiName(name) ? t.nameWrong : undefined}
                />
              </div>
              <p className={styles.note}>
                {t.upiNote[0]} <b>{t.received}</b> {t.upiNote[1]}
              </p>
            </div>
          ) : (
            <div className={styles.fields}>
              <div>
                <p className={styles.label}>{t.company}</p>
                <SelectBox
                  className={styles.select}
                  label={t.company}
                  text={COMPANY[company]}
                  value={company}
                  options={PAYMENT_GATEWAYS.map((value) => ({ value, label: COMPANY[value] }))}
                  onChange={(value) => {
                    setCompany(value as PaymentGateway);
                    setEntered(NO_KEYS);
                    setTouched({});
                  }}
                />
              </div>
              <div className={styles.two}>
                {keyField('id', company === 'RAZORPAY' ? 'Key ID' : 'App ID')}
                {keyField('secret', company === 'RAZORPAY' ? 'Key Secret' : 'Secret Key')}
              </div>
              {company === 'RAZORPAY' ? keyField('webhook', 'Webhook secret', hook) : null}
              <div className={styles.modeRow}>
                <span className={styles.label}>{t.mode}</span>
                <div className={styles.segment} role="group" aria-label={t.mode}>
                  {PAYMENT_MODES.map((one) => (
                    <button key={one} type="button" aria-pressed={one === mode} onClick={() => setMode(one)}>
                      {t.modes[one]}
                    </button>
                  ))}
                </div>
                <Button variant="outline" disabled={!saved || saved.tested || typing} onClick={() => setAsking('test')}>
                  {t.rupeeTest}
                </Button>
              </div>
              <p className={styles.hint} role="status">
                {typing ? t.keysNew : !saved ? t.keysNone : saved.tested ? t.keysTested : back ? fill(messages.pay.asking, { name: COMPANY[company] }) : t.keysUntested}
              </p>
              {mode === 'TEST' ? <p className={styles.hint}>{t.testOnly}</p> : null}
            </div>
          )}
          <div className={styles.actions}>
            <Button disabled={!mayGo} onClick={() => setAsking(!byUpi && typing ? 'keys' : 'method')}>
              {t.save}
            </Button>
          </div>
          <ResetToDefault
            sub={t.resetSub}
            reason={false}
            lines={[
              ...(method.provider === defaults.method.provider ? [] : [{ label: t.way, now: nameOf(method), standard: nameOf(defaults.method) }]),
              ...(upi.id === defaults.upi.id ? [] : [{ label: 'UPI ID', now: upi.id, standard: defaults.upi.id }]),
              ...(upi.name === defaults.upi.name ? [] : [{ label: t.nameShort, now: upi.name, standard: defaults.upi.name }]),
            ]}
            send={() => send({ method: defaults.method, upi: defaults.upi })}
            onDone={() => {
              setByUpi(true);
              done();
            }}
          />
        </section>
        <PaymentPreview upi={byUpi ? (upiRight ? { id, name } : null) : undefined} company={COMPANY[company]} example={settings.example} />
      </div>
      {asking === 'test' ? (
        <ReasonDialog<{ url: string }>
          noReason
          title={t.askTest}
          sub={fill(mode === 'TEST' ? t.askTestFree : t.askTestSub, { name: COMPANY[company] })}
          button={t.goTest}
          send={() => api<{ url: string }>('/admin/payment/test', { method: 'POST', body: { provider: company, mode } })}
          onClose={() => setAsking(null)}
          onDone={({ url }) => window.location.assign(url)}
        />
      ) : asking ? (
        <ReasonDialog
          noReason
          title={asking === 'keys' ? t.askKeys : other ? t.askWay : t.askUpi}
          sub={asking === 'keys' ? fill(t.askKeysSub, { name: `${COMPANY[company]} (${t.modes[mode]})` }) : other ? fill(t.askWaySub, { name: nameOf(wanted) }) : fill(t.askUpiSub, { id })}
          button={asking === 'keys' ? t.keepKeys : t.yes}
          send={() => (asking === 'keys' ? api('/admin/payment/keys', { method: 'POST', body: { provider: company, mode, ...own } }) : send({ method: wanted, ...(byUpi && upiNew && { upi: { id, name } }) }))}
          onClose={() => setAsking(null)}
          onDone={() => {
            toast(messages.settings.saved);
            done();
          }}
        />
      ) : null}
    </>
  );
}
