'use client';

import { type FormEvent, useEffect, useState } from 'react';
import { cleanText, isFullName, isIndianMobile, isSiteMessage, LIMITS } from '@aangan/validation';
import { Captcha } from '../../../components/Captcha';
import { Icon } from '../../../components/icons';
import { OneLine } from '../../../components/OneLine';
import { PhoneField } from '../../../components/PhoneField';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SocialLinks } from '../../../components/SocialLinks';
import { TextArea } from '../../../components/TextArea';
import { TextField } from '../../../components/TextField';
import { UnfinishedGuard } from '../../../components/UnfinishedGuard';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { otpErrorText } from '../../../lib/otp-errors';
import { leaveForm, useUnfinished } from '../../../lib/unfinished';
import { siteHours, type SupportContact } from '../../../lib/support-hours';
import styles from './About.module.css';
import { SITE_ICON } from './site-icons';
import { useAnswer } from './useAnswer';

const EMPTY = { name: '', phone: '', text: '' };

/** "Contact us": the message goes to Aangan by email. Call and WhatsApp only where Aangan has set its numbers. */
export function ContactCard({ initial }: { initial: SupportContact | null }) {
  const { messages, locale, brand } = usePreferences();
  const { site: t, otp, register, supportHours } = messages;
  const { data: contact } = useAnswer(initial, '/support/contact');
  const [form, setForm] = useState(EMPTY);
  const [left, setLeft] = useState<Partial<Record<keyof typeof EMPTY, boolean>>>({});
  const [token, setToken] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const [state, setState] = useState<'open' | 'busy' | 'sent'>('open');
  const [error, setError] = useState<string | null>(null);
  // Sent here by an error screen: its number goes along (Common p4).
  const [crash, setCrash] = useState<string | null>(null);
  useEffect(() => setCrash(/^[A-Za-z0-9_-]{4,40}$/.exec(new URLSearchParams(window.location.search).get('error') ?? '')?.[0] ?? null), []);
  const begun = Boolean(form.name.trim() || form.phone || form.text.trim());
  const right = isFullName(form.name) && isIndianMobile(form.phone) && isSiteMessage(form.text.trim());
  useUnfinished(begun && state !== 'sent', () => leaveForm(() => setForm(EMPTY)), { hold: state === 'busy' });

  const set = (key: keyof typeof EMPTY) => (value: string) => {
    setForm((old) => ({ ...old, [key]: value }));
    setError(null);
  };
  const leave = (key: keyof typeof EMPTY) => () => setLeft((old) => ({ ...old, [key]: true }));
  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!right || token === null || state === 'busy') return;
    setState('busy');
    setError(null);
    const res = await api('/site/message', { method: 'POST', body: { name: cleanText(form.name), phone: form.phone, text: form.text.trim(), captchaToken: token, ...(crash && { errorCode: crash }) } });
    // A token works only once.
    setToken(null);
    setRound((n) => n + 1);
    if (res.ok) {
      setForm(EMPTY);
      setLeft({});
      setState('sent');
      return;
    }
    setState('open');
    const { code } = res.error;
    setError(code === 'MESSAGE_DAY_FULL' ? t.dayFull : code === 'CAPTCHA_FAILED' || code === 'NETWORK' || code === 'TOO_MANY_REQUESTS' ? otpErrorText(otp, res) : t.notSent);
  };

  return (
    <section className={styles.contact} id="contact" aria-labelledby="contact-title">
      <UnfinishedGuard />
      <h2 id="contact-title">{t.contactTitle}</h2>
      {contact?.phone || contact?.whatsapp ? (
        <>
          <p className={styles.timeWeb}>{siteHours(supportHours, t.supportTime, contact, locale)}</p>
          <span className={styles.timePhone}>
            <Icon path={SITE_ICON.clock} size={15} strokeWidth={2.2} />
            {siteHours(supportHours, t.supportShort, contact, locale, 'short')}
          </span>
        </>
      ) : null}
      {state === 'sent' ? (
        <div className={styles.sent} role="status">
          <span>
            <Icon path={SITE_ICON.tick} size={24} strokeWidth={2.6} />
          </span>
          <strong>{t.sent}</strong>
          <p>{t.sentSub}</p>
          <button type="button" onClick={() => setState('open')}>
            {t.another}
          </button>
        </div>
      ) : (
        <form className={styles.form} onSubmit={(e) => void send(e)} noValidate>
          <TextField label={t.name} value={form.name} onChange={(e) => set('name')(e.target.value)} onBlur={leave('name')} autoComplete="name" maxLength={LIMITS.fullName} error={left.name && form.name !== '' && !isFullName(form.name) ? register.nameInvalid : undefined} />
          <PhoneField label={t.phone} value={form.phone} onChange={set('phone')} />
          <TextArea label={t.msg} rows={4} value={form.text} onChange={(e) => set('text')(e.target.value)} onBlur={leave('text')} maxLength={LIMITS.siteMessage} error={left.text && form.text !== '' && !isSiteMessage(form.text.trim()) ? t.msgShort : undefined} />
          {crash ? <p className={styles.crash}>{fill(t.withError, { n: crash })}</p> : null}
          {begun ? <Captcha onToken={setToken} resetKey={round} /> : null}
          {error ? (
            <div className={styles.error}>
              <OneLine>{error}</OneLine>
            </div>
          ) : null}
          <button type="submit" className={styles.send} disabled={!right || token === null || state === 'busy'} aria-busy={state === 'busy'}>
            {state === 'busy' ? t.sending : t.send}
          </button>
        </form>
      )}
      {contact?.phone || contact?.whatsapp || brand.email ? (
        <div className={styles.direct}>
          {contact?.phone ? <a href={`tel:${contact.phone}`}>{t.call}</a> : null}
          {contact?.whatsapp ? (
            <a href={`https://wa.me/${contact.whatsapp.replace('+', '')}`} target="_blank" rel="noopener noreferrer">
              {t.whatsapp}
            </a>
          ) : null}
          {brand.email ? <a href={`mailto:${brand.email}`}>{messages.login.email}</a> : null}
        </div>
      ) : null}
      {brand.social.length ? (
        <div className={styles.social}>
          <SocialLinks />
        </div>
      ) : null}
    </section>
  );
}
