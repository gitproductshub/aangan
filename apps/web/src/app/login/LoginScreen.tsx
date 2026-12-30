'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { Brand } from '../../components/Brand';
import { Captcha } from '../../components/Captcha';
import { FieldBox } from '../../components/FieldBox';
import { Icon } from '../../components/icons';
import { LabelRow } from '../../components/LabelRow';
import { LanguageSwitch } from '../../components/LanguageSwitch';
import { OneLine } from '../../components/OneLine';
import { PolicyDialog } from '../../components/PolicyDialog';
import { UnfinishedGuard } from '../../components/UnfinishedGuard';
import { usePolicy } from '../../lib/policy';
import { usePreferences } from '../../components/PreferencesProvider';
import { ThemeToggle } from '../../components/ThemeToggle';
import { fill } from '../../i18n/config';
import { cleanOtpInput, isEmail, LIMITS, normalizeEmail } from '@aangan/validation';
import { api } from '../../lib/api';
import { dropLayers, forgetLayers } from '../../lib/back-guard';
import { endUnfinished, leaveForm, useUnfinished } from '../../lib/unfinished';
import { useIdleClear } from '../../lib/useIdleClear';
import { loginErrorText } from '../../lib/login-errors';
import { TwoFactorCard } from './TwoFactorCard';
import styles from './Login.module.css';

const HOUSE = 'M5 12l-2 0l9-9l9 9l-2 0M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7M9 21v-6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v6';
const CHECK = 'M5 12l5 5l10-10';
const BACK = 'M5 12h14M5 12l6 6M5 12l6-6';
const MAIL = 'M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM3 7l9 6l9-6';

function GoogleMark() {
  return (
    <svg width="22" height="22" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0C14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3c-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

/**
 * Login (V3-2, V4-10; locked screen, one card: owner rule 15 Dec). Email -> security check -> "Send OTP" -> code ->
 * logged in. "Remember me" = stays logged in on this device (owner rule 15 Dec, V5 point 26); the server decides
 * how long. "Continue with Google" (Phase 1.6): same security check, then Google's account chooser; the server sends
 * the browser back to /app, or to /login?google=<CODE> with the reason.
 */
export function LoginScreen({ halfDone = false }: { halfDone?: boolean }) {
  const { messages, locale } = usePreferences();
  const t = messages.login;
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [remember, setRemember] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [captchaKey, setCaptchaKey] = useState(0);
  const [waitingCaptcha, setWaitingCaptcha] = useState(false);
  // "Continue with Google" pressed: waits for the security check, then opens Google (the page leaves).
  const [googleWaiting, setGoogleWaiting] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [sentAt, setSentAt] = useState<number | null>(null);
  // "Change email" pressed: the field is open. Its code stays good until another email is typed (owner, 23/12/2026).
  const [editing, setEditing] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  // One verify request at a time: the 6th digit (or a paste) verifies by itself, Enter / the button cannot send it twice.
  const [verifying, setVerifying] = useState(false);
  const verifyingNow = useRef(false);
  const codeInput = useRef<HTMLInputElement>(null);
  // A code went out: the cursor goes to its box, once the box is really there (also on a slow phone).
  useEffect(() => {
    if (sentAt !== null) codeInput.current?.focus();
  }, [sentAt]);
  const emailInput = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [policyOpen, setPolicyOpen] = useState<'terms' | 'privacy' | null>(null);
  const closePolicy = useCallback(() => setPolicyOpen(null), []);
  const policy = usePolicy(policyOpen !== null);
  // Super Admin "Login method" (V5-27): Google + email show unless login is phone only.
  const [emailLogin, setEmailLogin] = useState(true);
  // Emergency switch "No Google login" (Phase 10.6).
  const [googleLogin, setGoogleLogin] = useState(true);
  // Validation (owner rule 16 Dec, V5-28): the hint under the field shows once the member left it with a wrong email.
  const [emailTouched, setEmailTouched] = useState(false);
  const emailOk = isEmail(email);
  const emailHint = emailTouched && email.trim() !== '' && !emailOk;
  // Correct code but no account with this email (told only after the code: no account enumeration, V5-24).
  const [noAccount, setNoAccount] = useState(false);
  // Authenticator step (Phase 1.10): after the code / Google, the card asks for the 6-digit app code.
  const [twoFactor, setTwoFactor] = useState<'verify' | 'setup' | null>(halfDone ? 'verify' : null);
  const backToLogin = useCallback(() => setTwoFactor(null), []);
  // "Resend" waits as long as the server says (30 s between codes); counts down every second.
  const [resendIn, setResendIn] = useState(0);
  useEffect(() => {
    if (resendIn <= 0) return;
    const id = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(id);
  }, [resendIn]);

  useEffect(() => {
    let cancelled = false;
    void api<{ email: boolean; google?: boolean }>('/auth/login-options').then((res) => {
      if (cancelled || !res.ok) return;
      setEmailLogin(res.data.email !== false);
      setGoogleLogin(res.data.google !== false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Already logged in (Back past the panel, or a typed address): the panel, never the login card (owner, 23/12/2026).
  useEffect(() => {
    let active = true;
    // The next login gets its own hold on Back; one left by a half-done two-step login (page reloaded) goes.
    forgetLayers('panel');
    if (!halfDone) void dropLayers('twoFactor');
    void api<{ member: object | null; locked?: object }>('/auth/session').then((res) => {
      // Locked (Super Admin / staff): its lock screen is there.
      if (active && res.ok && (res.data.member ?? res.data.locked)) router.replace('/app');
    });
    return () => {
      active = false;
    };
  }, [router, halfDone]);

  // Back from Google without a login: say why (the code is in the address once; removed so a reload does not repeat it).
  useEffect(() => {
    const url = new URL(window.location.href);
    const code = url.searchParams.get('google');
    if (!code) return;
    url.searchParams.delete('google');
    // With Next.js's own note in the entry: without it the router loads the whole page again on the next step back.
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
    if (code === 'ACCOUNT_NOT_FOUND') setNoAccount(true);
    else setError(loginErrorText(messages, { ok: false, status: 0, error: { code } }));
  }, []); // only once, on arrival

  // Back button on Google's screen: the browser may show this page from its memory, so the button works again.
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) setGoogleBusy(false);
    };
    window.addEventListener('pageshow', onShow);
    return () => window.removeEventListener('pageshow', onShow);
  }, []);

  const startGoogle = useCallback(
    async (captchaToken: string) => {
      setGoogleBusy(true);
      setError(null);
      setNoAccount(false);
      const res = await api<{ url: string }>('/auth/google/start', {
        method: 'POST',
        body: { captchaToken, rememberMe: remember, locale },
      });
      setToken(null);
      setCaptchaKey((k) => k + 1); // a token works only once
      if (res.ok) return window.location.assign(res.data.url);
      setGoogleBusy(false);
      setError(loginErrorText(messages, res));
    },
    [remember, locale, messages],
  );

  useEffect(() => {
    if (googleWaiting && token !== null) {
      setGoogleWaiting(false);
      void startGoogle(token);
    }
  }, [googleWaiting, token, startGoogle]);

  const onGoogle = () => {
    if (googleBusy || googleWaiting) return;
    if (token === null) {
      setError(null);
      return setGoogleWaiting(true);
    }
    void startGoogle(token);
  };

  const sendCode = useCallback(
    async (captchaToken: string) => {
      const to = email.trim();
      setBusy(true);
      setError(null);
      const res = await api<{ resendAfterSeconds: number }>('/otp/email/send', {
        method: 'POST',
        body: { email: to, purpose: 'login', locale, captchaToken },
      });
      setBusy(false);
      setToken(null);
      setCaptchaKey((k) => k + 1); // a token works only once: every try gets a fresh check
      if (!res.ok) {
        if (res.error.code === 'OTP_TOO_SOON') setResendIn(res.error.retryAfterSeconds ?? 30);
        return setError(loginErrorText(messages, res));
      }
      setSentTo(to);
      setEditing(false);
      setSentAt(Date.now());
      setCode('');
      setNoAccount(false);
      setResendIn(res.data.resendAfterSeconds);
    },
    [email, locale, messages],
  );

  // "Send OTP" pressed before the security check finished: send as soon as it is done.
  useEffect(() => {
    if (waitingCaptcha && token !== null) {
      setWaitingCaptcha(false);
      void sendCode(token);
    }
  }, [waitingCaptcha, token, sendCode]);

  const onSend = () => {
    // The button is off until the email is right (V5-28); Enter in the field must not send a wrong one either.
    if (!isEmail(email)) return setEmailTouched(true);
    if (token === null) {
      setError(null);
      return setWaitingCaptcha(true);
    }
    void sendCode(token);
  };

  const onVerify = async (value: string) => {
    if (!sentTo || value.length !== 6 || verifyingNow.current) return;
    verifyingNow.current = true;
    setVerifying(true);
    setBusy(true);
    setError(null);
    const res = await api<{ twoFactor?: 'verify' | 'setup' }>('/auth/login/email', {
      method: 'POST',
      body: { email: sentTo, code: value, rememberMe: remember },
    });
    if (res.ok && res.data.twoFactor) {
      verifyingNow.current = false;
      setVerifying(false);
      setBusy(false);
      // The next card has a hold on Back of its own.
      await endUnfinished();
      return setTwoFactor(res.data.twoFactor);
    }
    if (res.ok) {
      await endUnfinished();
      return router.replace('/app');
    }
    verifyingNow.current = false;
    setVerifying(false);
    setBusy(false);
    if (res.error.code === 'ACCOUNT_NOT_FOUND') return setNoAccount(true);
    // Wrong / expired code (V5-28 small fix): empty box, cursor back in it, Verify waits for a new code.
    if (['OTP_WRONG', 'OTP_EXPIRED', 'OTP_LOCKED'].includes(res.error.code ?? '')) {
      setCode('');
      codeInput.current?.focus();
    }
    setError(loginErrorText(messages, res));
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (waitsForCode && code.length === 6) void onVerify(code);
    else if (!waitsForCode) onSend();
  };

  const sending = busy || waitingCaptcha;
  // From "Send OTP" on, the email cannot be touched by mistake; only "Change email" opens it (owner rule 22/12/2026).
  // The code belongs to the address it went to: while the field still says that address, no new code can be sent from it.
  const waitsForCode = sentTo !== null && normalizeEmail(email) === normalizeEmail(sentTo);
  const emailLocked = sending || (waitsForCode && !editing);
  const resending = waitsForCode && !editing;
  const changeEmail = () => {
    setEditing(true);
    setWaitingCaptcha(false);
    requestAnimationFrame(() => emailInput.current?.focus());
  };

  // Left half-filled (owner, 16 Dec): after a while with no tap or key the card is empty again (not during a login).
  const clear = () => {
    // The email proven here for Registration is forgotten too.
    if (noAccount) void api('/auth/register/forget', { method: 'POST' });
    setEmail('');
    setEmailTouched(false);
    setSentTo(null);
    setEditing(false);
    setSentAt(null);
    setCode('');
    setError(null);
    setNoAccount(false);
    setWaitingCaptcha(false);
    setGoogleWaiting(false);
  };
  useIdleClear((email !== '' || sentTo !== null || noAccount) && !verifying && !googleBusy, sentAt, clear);

  // Back while the code is on its way or half typed asks first (owner rule 24/12/2026); an empty card does not.
  const two = messages.twoFactor;
  useUnfinished(sentTo !== null && !noAccount && twoFactor === null, () => leaveForm(clear), {
    hold: verifying,
    text: { title: two.leaveTitle, sub: two.leaveSub, stay: two.leaveStay, leave: two.leaveYes },
  });

  return (
    <div className={styles.root} data-surface="panel">
      <header className={styles.header}>
        <Brand />
        <div className={styles.headerRight}>
          <LanguageSwitch />
          <ThemeToggle />
        </div>
      </header>

      <main className={styles.main}>
        <div className={styles.web}>
          <div className={styles.brandPanel}>
            <span className={styles.brandIcon}>
              <Icon path={HOUSE} size={30} />
            </span>
            <h2 className={styles.brandTitle}>{t.brandTitle}</h2>
            <p className={styles.brandSub}>{t.brandSub}</p>
            <ul className={styles.features}>
              {t.features.map((f) => (
                <li key={f} className={styles.feature}>
                  <span className={styles.tick}>
                    <Icon path={CHECK} size={16} strokeWidth={2.6} />
                  </span>
                  {f}
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className={styles.right}>
          {twoFactor ? null : (
            <Link href="/" className={styles.back}>
              <Icon path={BACK} size={18} />
              {t.backSite}
            </Link>
          )}
          {twoFactor ? (
            <TwoFactorCard first={twoFactor} onBack={backToLogin} />
          ) : (
          <form className={`${styles.glass} ${styles.form}`} onSubmit={onSubmit} noValidate>
            <div className={`${styles.intro} ${styles.introCentre}`}>
              <h1 className={styles.title}>{t.welcome}</h1>
              <p className={styles.sub}>{t.loginSub}</p>
            </div>
            {emailLogin && googleLogin ? (
              <>
                <button
                  type="button"
                  className={styles.google}
                  onClick={onGoogle}
                  // Off (light) until the security check says Success; again after the check expires (owner, 17 Dec).
                  disabled={googleBusy || token === null}
                  aria-busy={googleBusy || googleWaiting}
                >
                  <GoogleMark />
                  {t.google}
                </button>
                <div className={styles.or}>{t.orEmail}</div>
              </>
            ) : null}
            <div>
              <LabelRow
                action={(waitsForCode && !editing) || waitingCaptcha ? { text: messages.otp.changeEmail, disabled: busy, onClick: changeEmail } : undefined}
              >
                <label htmlFor="email" className={styles.label}>
                  {t.email}
                </label>
              </LabelRow>
              <FieldBox className={styles.emailBox}>
                <Icon path={MAIL} size={20} strokeWidth={1.8} />
                <input
                  id="email"
                  ref={emailInput}
                  disabled={emailLocked}
                  type="email"
                  autoComplete="email"
                  inputMode="email"
                  placeholder="ramesh@gmail.com"
                  className={styles.emailInput}
                  maxLength={LIMITS.email}
                  aria-invalid={emailHint || undefined}
                  aria-describedby={emailHint ? 'email-hint' : undefined}
                  value={email}
                  onBlur={() => {
                    setEmailTouched(true);
                    if (!editing || !waitsForCode) return;
                    // Left without a change: locked again, the code already sent goes on.
                    setEditing(false);
                    setEmail(sentTo);
                  }}
                  onChange={(e) => {
                    const next = e.target.value;
                    setEmail(next);
                    setError(null);
                    if (sentTo !== null && normalizeEmail(next) === normalizeEmail(sentTo)) return;
                    setCode('');
                    setNoAccount(false);
                    if (!noAccount) return;
                    // The email proven here for Registration is forgotten too; its code is used up.
                    void api('/auth/register/forget', { method: 'POST' });
                    setSentTo(null);
                    setSentAt(null);
                  }}
                />
              </FieldBox>
              {emailHint ? (
                <p id="email-hint" className={styles.fieldHint} aria-live="polite">
                  {messages.otp.emailInvalid}
                </p>
              ) : null}
              {waitsForCode ? (
                <div className={styles.codeBox}>
                  <label htmlFor="code" className={styles.codeLabel}>
                    {messages.otp.enterCode}
                  </label>
                  <div className={styles.codeRow}>
                    <input
                      id="code"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      data-field
                      ref={codeInput}
                      placeholder="••••••"
                      className={styles.codeInput}
                      value={code}
                      onChange={(e) => {
                        // Digits only; a pasted "123 456" or "Code: 123456" works too (no maxLength cutting it).
                        const next = cleanOtpInput(e.target.value);
                        setCode(next);
                        setError(null);
                        setNoAccount(false);
                        if (next.length === 6) void onVerify(next);
                      }}
                    />
                    <button
                      type="submit"
                      className={`${styles.verify} ${code.length === 6 ? styles.verifyReady : ''}`}
                      disabled={busy || code.length !== 6}
                      aria-busy={verifying}
                    >
                      {messages.otp.verify}
                    </button>
                  </div>
                  {/* "Verifying…" goes in the note line, so the button keeps its size and all 6 digits stay visible. */}
                  <p className={styles.codeNote} role={verifying ? 'status' : undefined}>
                    {verifying ? messages.otp.verifying : messages.otp.codeSentTo}
                  </p>
                </div>
              ) : null}
            </div>
            <Captcha onToken={setToken} resetKey={captchaKey} />
            {error ? (
              <OneLine className={styles.error}>{error}</OneLine>
            ) : null}
            {noAccount ? (
              <div className={styles.noAccount}>
                <OneLine className={styles.error}>{t.noAccount}</OneLine>
                {/* Registration opens with this email already verified (the server gave a 15-minute ticket). */}
                <Link href="/register" className={styles.register}>
                  {t.register}
                </Link>
              </div>
            ) : null}
            <div className={styles.remember}>
              {/* Only the box ticks (owner rule 15 Dec); its tap area is 44px. */}
              <button
                type="button"
                role="checkbox"
                aria-checked={remember}
                aria-labelledby="remember-text"
                title={t.rememberSub}
                className={styles.boxTap}
                onClick={() => setRemember((v) => !v)}
              >
                <span className={styles.box}>
                  <Icon path={CHECK} size={12} strokeWidth={3.4} />
                </span>
              </button>
              <span id="remember-text">{t.remember}</span>
            </div>
            <button
              // Two different buttons: a tap that began on "Send OTP" (off) can never end as a "Resend".
              key={resending ? 'resend' : 'send'}
              type={waitsForCode ? 'button' : 'submit'}
              className={styles.send}
              disabled={sending || !emailOk || token === null || (waitsForCode && (editing || resendIn > 0))}
              aria-busy={sending}
              onClick={waitsForCode ? onSend : undefined}
            >
              {resending ? (resendIn > 0 ? fill(messages.otp.resendIn, { s: resendIn }) : messages.otp.resend) : t.sendOtp}
            </button>
            <div className={styles.rule} />
            <div className={styles.newPanel}>
              {/* With "no account" above, its own Create account is the one to press: shown once (owner, 16 Dec). */}
              {noAccount ? null : (
                <div className={styles.newRow}>
                  <span className={styles.newText}>{t.newAcc}</span>
                  <Link href="/register" className={styles.register}>
                    {t.register}
                  </Link>
                </div>
              )}
              <p className={styles.terms}>
                <span className={styles.termsPre}>{t.lgPre}</span>
                <span className={styles.nowrap}>
                  <button type="button" className={styles.link} onClick={() => setPolicyOpen('terms')}>
                    {t.cTerms}
                  </button>
                  {t.lgAnd}
                  <button type="button" className={styles.link} onClick={() => setPolicyOpen('privacy')}>
                    {t.cPriv}
                  </button>
                </span>
                {t.lgPost}
              </p>
            </div>
          </form>
          )}
        </div>
      </main>

      {policyOpen ? (
        <PolicyDialog
          kind={policyOpen}
          source={policy}
          onClose={closePolicy}
        />
      ) : null}
      <UnfinishedGuard />
    </div>
  );
}
