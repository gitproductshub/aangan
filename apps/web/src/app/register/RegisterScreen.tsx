'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import {
  cleanOtpInput,
  isCity,
  isEmail,
  isFullName,
  isIndianMobile,
  LIMITS,
  normalizeEmail,
  REGISTER_ROLES,
  type RegisterRole,
} from '@aangan/validation';
import { Brand } from '../../components/Brand';
import { Captcha } from '../../components/Captcha';
import { Icon } from '../../components/icons';
import { LabelRow } from '../../components/LabelRow';
import { LanguageSwitch } from '../../components/LanguageSwitch';
import { OneLine } from '../../components/OneLine';
import { PhoneField } from '../../components/PhoneField';
import { PolicyDialog } from '../../components/PolicyDialog';
import { UnfinishedGuard } from '../../components/UnfinishedGuard';
import { useFriendCode } from '../invite/useFriendCode';
import { InviteStrip, useInvite } from '../invite/InviteStrip';
import { usePolicy } from '../../lib/policy';
import { ROLE_ICONS } from '../../lib/role-icons';
import { usePreferences } from '../../components/PreferencesProvider';
import { SkeletonList } from '../../components/Skeleton';
import { TextField } from '../../components/TextField';
import { ThemeToggle } from '../../components/ThemeToggle';
import { fill } from '../../i18n/config';
import type { Messages } from '../../i18n/messages';
import { api, type ApiResult } from '../../lib/api';
import { otpErrorText } from '../../lib/otp-errors';
import { endUnfinished, leaveForm, useUnfinished } from '../../lib/unfinished';
import { useIdleClear } from '../../lib/useIdleClear';
import auth from '../login/Login.module.css';
import styles from './Register.module.css';

const HOUSE = 'M5 12l-2 0l9-9l9 9l-2 0M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7M9 21v-6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v6';
const BACK = 'M5 12h14M5 12l6 6M5 12l6-6';
const SITE = 'M3 12l9-8l9 8M5 10v10h14V10';
const CHECK = 'M5 12l5 5l10-10';
const SHIELD = 'M12 3l7 3v6c0 4.5-3 7.5-7 9c-4-1.5-7-4.5-7-9V6zM9 12l2 2l4-4';
const LOCK = 'M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4';

type Failure = Extract<ApiResult<unknown>, { ok: false }>;

/** Registration answers in simple words, one line (owner rule 16 Dec). */
function registerErrorText(m: Messages, res: Failure): string {
  switch (res.error.code) {
    case 'EMAIL_TAKEN':
      return m.register.emailTaken;
    case 'EMAIL_RESERVED':
      return m.register.emailReserved;
    case 'PHONE_TAKEN':
      return m.register.phoneTaken;
    case 'EMAIL_NOT_VERIFIED':
      return m.register.notVerified;
    case 'POLICY_CHANGED':
      return m.register.policyChanged;
    case 'INVITE_NOT_VALID':
      return m.invite.gone;
    case 'TEAM_INVITE_EMAIL':
      return m.invite.teamEmail;
    default:
      return otpErrorText(m.otp, res);
  }
}

/** Forget the email proven at login in this browser (Cancel / card cleared). */
function forgetTicket() {
  return api('/auth/register/forget', { method: 'POST' });
}

/**
 * Registration in 2 steps (V3-2, Common p3; locked screen). Step 1: role (one account = one role, for ever) + Terms
 * and Privacy, 2 separate boxes, never pre-ticked. Step 2: role (fixed), full name, +91 phone, email + code (behind
 * the security check), city; then the account is made and the member goes to the dashboard. Coming from a login
 * that proved the email (code or Google) but found no account, the email arrives already verified (15 minutes).
 */
export function RegisterScreen() {
  const { messages, locale } = usePreferences();
  const t = messages.register;
  const router = useRouter();
  const [step, setStep] = useState<1 | 2>(1);

  // Step 1
  // Came with a demo invite of Super Admin (P1 Demo): only its role is shown, chosen and fixed (owner rule 24/12/2026).
  const invite = useInvite();
  // Came with "Invite friends" of a member (Phase 3.8): nothing on the screen changes.
  const friend = useFriendCode();
  const [picked, setPicked] = useState<RegisterRole | null>(null);
  const role = invite.offer?.role ?? picked;
  const [agreeT, setAgreeT] = useState(false);
  const [agreeP, setAgreeP] = useState(false);
  const [consentErr, setConsentErr] = useState(false);
  const [policyOpen, setPolicyOpen] = useState<'terms' | 'privacy' | null>(null);
  const closePolicy = useCallback(() => setPolicyOpen(null), []);
  const policy = usePolicy(true);
  // The version this person agrees to: the first one shown here. A newer one (also after a language change) must be
  // ticked again: the server refuses the old one (POLICY_CHANGED).
  const agreesTo = useRef<string | null>(null);
  if (policy.policy) agreesTo.current ??= policy.policy.version;
  const step1Ok = role !== null && agreeT && agreeP;

  // Step 2
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [city, setCity] = useState('');
  const [touched, setTouched] = useState({ name: false, email: false, city: false });
  // Email verified: by a code here (proof), or already at login (ticket cookie, emailFromLogin).
  const [proof, setProof] = useState<{ email: string; value: string } | null>(null);
  const [emailFromLogin, setEmailFromLogin] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [captchaKey, setCaptchaKey] = useState(0);
  const [waitingCaptcha, setWaitingCaptcha] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [sentAt, setSentAt] = useState<number | null>(null);
  // "Change email" pressed: the field is open. Its code / "verified" stays good until a code goes to another email.
  const [editing, setEditing] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const verifyingNow = useRef(false);
  const codeInput = useRef<HTMLInputElement>(null);
  // A code went out: the cursor goes to its box, once the box is really there (also on a slow phone).
  useEffect(() => {
    if (sentAt !== null) codeInput.current?.focus();
  }, [sentAt]);
  const emailInput = useRef<HTMLInputElement>(null);
  const [resendIn, setResendIn] = useState(0);
  const [detErr, setDetErr] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  // Emergency switch "No new accounts" (Phase 10.6): said before anybody fills in a form for nothing.
  const [closed, setClosed] = useState(false);
  useEffect(() => {
    let gone = false;
    void api<{ signup?: boolean }>('/auth/login-options').then((res) => {
      if (!gone && res.ok) setClosed(res.data.signup === false);
    });
    return () => {
      gone = true;
    };
  }, []);
  const creatingNow = useRef(false);

  // The address that is verified, or has a code on its way. While the field still says it, no new code can be sent
  // (owner, 23/12/2026).
  const knownEmail = proof?.email ?? emailFromLogin ?? sentTo;
  const sameEmail = knownEmail !== null && normalizeEmail(email) === normalizeEmail(knownEmail);
  const emailOk = sameEmail && (proof !== null || emailFromLogin !== null);
  const waitsForCode = sameEmail && !emailOk;
  const nameOk = isFullName(name);
  const phoneOk = isIndianMobile(phone);
  const cityOk = isCity(city);
  const emailFormatOk = isEmail(email);

  // Early check (owner, 16 Dec): as soon as the email is verified (and the number typed), say if either already has an
  // account, instead of after "Continue". Never before the email is verified: strangers' data cannot be tested.
  const checkKey = emailOk ? `${normalizeEmail(email)}|${phoneOk ? phone : ''}` : null;
  const [checked, setChecked] = useState<{ key: string; emailTaken: boolean; emailReserved?: boolean; phoneTaken: boolean } | null>(
    null,
  );
  const check = checked !== null && checked.key === checkKey ? checked : null;
  const checkPending = checkKey !== null && check === null;
  const takenText = check?.emailTaken
    ? t.emailTaken
    : check?.emailReserved
      ? t.emailReserved
      : check?.phoneTaken
        ? t.phoneTaken
        : null;
  // A reserved email has no account to log in to: only "use another email", no Log in link (owner rule 19 Dec).
  const showLogin = takenText !== null && !check?.emailReserved;
  useEffect(() => {
    if (checkKey === null) return;
    let cancelled = false;
    void api<{ emailTaken: boolean; emailReserved?: boolean; phoneTaken: boolean }>('/auth/register/check', {
      method: 'POST',
      body: { email: email.trim(), ...(phoneOk ? { phone } : {}), ...(proof ? { emailProof: proof.value } : {}) },
    }).then((res) => {
      if (cancelled) return;
      if (res.ok) return setChecked({ key: checkKey, ...res.data });
      // Not counted as taken; the final Continue checks again. The proof ran out: verify again.
      setChecked({ key: checkKey, emailTaken: false, phoneTaken: false });
      if (res.error.code === 'EMAIL_NOT_VERIFIED') {
        setProof(null);
        setEmailFromLogin(null);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [checkKey]); // the key holds email, phone and the verified state

  const step2Ok = nameOk && phoneOk && emailOk && cityOk && takenText === null;

  useEffect(() => {
    if (resendIn <= 0) return;
    const id = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(id);
  }, [resendIn]);

  // Email already proven at login (no account yet): filled in and verified.
  useEffect(() => {
    let cancelled = false;
    void api<{ email: string | null }>('/auth/register/prefill').then((res) => {
      if (cancelled || !res.ok || !res.data.email) return;
      setEmailFromLogin(res.data.email);
      setEmail(res.data.email);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const toStep2 = useCallback(() => {
    if (!step1Ok) return setConsentErr(true);
    setConsentErr(false);
    setStep(2);
    window.scrollTo(0, 0);
  }, [step1Ok]);

  // Step 1 goes on by itself the moment the role and both boxes are done (owner, 16 Dec); Continue still works.
  // Only when the last of them is just done: after Back, step 1 stays until the member presses Continue.
  const wasStep1Ok = useRef(step1Ok);
  useEffect(() => {
    const justDone = step1Ok && !wasStep1Ok.current;
    wasStep1Ok.current = step1Ok;
    if (!justDone || step !== 1 || policyOpen !== null) return;
    const id = window.setTimeout(toStep2, 450); // the tick is seen first
    return () => window.clearTimeout(id);
  }, [step1Ok, step, policyOpen, toStep2]);

  const sendCode = useCallback(
    async (captchaToken: string) => {
      const to = email.trim();
      setBusy(true);
      setError(null);
      const res = await api<{ resendAfterSeconds: number }>('/otp/email/send', {
        method: 'POST',
        body: { email: to, purpose: 'register', locale, captchaToken },
      });
      setBusy(false);
      setToken(null);
      setCaptchaKey((k) => k + 1); // a token works only once
      if (!res.ok) {
        if (res.error.code === 'OTP_TOO_SOON') setResendIn(res.error.retryAfterSeconds ?? 30);
        return setError(otpErrorText(messages.otp, res));
      }
      // Another email now: the one verified before is forgotten.
      if (emailFromLogin !== null) void forgetTicket();
      setProof(null);
      setEmailFromLogin(null);
      setSentTo(to);
      setEditing(false);
      setSentAt(Date.now());
      setCode('');
      setResendIn(res.data.resendAfterSeconds);
    },
    [email, emailFromLogin, locale, messages],
  );

  useEffect(() => {
    if (waitingCaptcha && token !== null) {
      setWaitingCaptcha(false);
      void sendCode(token);
    }
  }, [waitingCaptcha, token, sendCode]);

  const onSend = () => {
    if (!emailFormatOk) return setTouched((v) => ({ ...v, email: true }));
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
    setError(null);
    const res = await api<{ proof: string }>('/otp/email/verify', {
      method: 'POST',
      body: { email: sentTo, purpose: 'register', code: value },
    });
    verifyingNow.current = false;
    setVerifying(false);
    if (res.ok) {
      setProof({ email: sentTo, value: res.data.proof });
      setEditing(false);
      setSentTo(null);
      setSentAt(null);
      setDetErr(false);
      setArm((n) => n + 1);
      return;
    }
    if (['OTP_WRONG', 'OTP_EXPIRED', 'OTP_LOCKED'].includes(res.error.code ?? '')) {
      setCode('');
      codeInput.current?.focus();
    }
    setError(otpErrorText(messages.otp, res));
  };

  // Step 2 ends by itself (owner, 16 Dec): when the email gets verified, the number is complete, or the member leaves a
  // field, and everything is right and free, the account is made without pressing Continue. Typing alone never sends
  // it (a city "Ah" on the way to "Ahmedabad" is valid already); the button still works.
  // Anything typed after that moment (e.g. while the check is on its way) cancels it.
  const [arm, setArm] = useState(0);
  const autoReady = step2Ok && check !== null && !creating;
  const formKey = [name, phone, email, city, proof?.value ?? '', emailFromLogin ?? ''].join('|');
  const armed = useRef({ n: 0, key: '', off: true });
  useEffect(() => {
    // A new arm (a counter, so arming twice is still a fresh start) remembers the form as it is right now.
    if (armed.current.n !== arm) armed.current = { n: arm, key: formKey, off: false };
    const now = armed.current;
    if (now.off) return;
    if (now.key !== formKey) now.off = true;
    else if (autoReady) {
      now.off = true;
      void finish();
    } else if (!checkPending) now.off = true;
  }, [arm, autoReady, checkPending, formKey]); // finish reads the latest state

  const finish = async () => {
    if (takenText !== null || creatingNow.current) return;
    if (!step2Ok) {
      setTouched({ name: true, email: true, city: true });
      return setDetErr(true);
    }
    // One request only, even when leaving a field (auto) and the button press come together.
    creatingNow.current = true;
    setCreating(true);
    setError(null);
    // Not loaded yet (slow network): once more, so the server always hears which version was agreed to.
    agreesTo.current ??= (await policy.load())?.version ?? null;
    const res = await api<{ twoFactor?: 'verify' | 'setup' }>('/auth/register', {
      method: 'POST',
      body: {
        role,
        acceptTerms: agreeT,
        acceptPrivacy: agreeP,
        policyVersion: agreesTo.current ?? '',
        fullName: name,
        phone,
        email: email.trim(),
        city,
        ...(proof ? { emailProof: proof.value } : {}),
        ...(invite.offer ? { inviteCode: invite.offer.code } : {}),
        ...(friend.current ? { referralCode: friend.current } : {}),
      },
    });
    // A role whose 2FA Super Admin switched on: the account is made, the login asks for the authenticator code.
    if (res.ok) {
      await endUnfinished();
      return router.replace(res.data.twoFactor ? '/login?step=2fa' : '/app');
    }
    creatingNow.current = false;
    setCreating(false);
    // The code proof was used or ran out: verify the email again.
    if (res.error.code === 'EMAIL_NOT_VERIFIED') {
      setProof(null);
      setEmailFromLogin(null);
    }
    // The invite ended or was used up meanwhile: the next Continue goes on without it, with the same role.
    if (res.error.code === 'INVITE_NOT_VALID' && !invite.offer?.team) {
      setPicked(role);
      invite.forget();
    }
    if (res.error.code === 'POLICY_CHANGED') {
      void policy.load().then((now) => {
        agreesTo.current = now?.version ?? null;
      });
      setAgreeT(false);
      setAgreeP(false);
      setStep(1);
    }
    setError(res.error.code === 'INVITE_NOT_VALID' && invite.offer?.team ? messages.invite.teamGone : registerErrorText(messages, res));
  };

  const onDetailsSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (waitsForCode && code.length === 6) void onVerify(code);
    else void finish();
  };

  // Left half-filled (owner, 16 Dec): after a while with no tap or key everything is cleared, back to step 1, and the
  // email proven at login is forgotten too.
  const filled = step === 2 || picked !== null || agreeT || agreeP || name !== '' || phone !== '' || email !== '' || city !== '';
  const clear = () => {
    void forgetTicket();
    setStep(1);
    setPicked(null);
    setAgreeT(false);
    setAgreeP(false);
    wasStep1Ok.current = false;
    setConsentErr(false);
    setPolicyOpen(null);
    setName('');
    setPhone('');
    setEmail('');
    setCity('');
    setTouched({ name: false, email: false, city: false });
    setProof(null);
    setEmailFromLogin(null);
    setSentTo(null);
    setEditing(false);
    setSentAt(null);
    setCode('');
    setWaitingCaptcha(false);
    setDetErr(false);
    setError(null);
    armed.current.off = true;
    window.scrollTo(0, 0);
  };
  useIdleClear(filled && !creating && !verifying, sentAt, clear);

  // Back in a form with something in it asks first (owner rule 24/12/2026). An email that only came along from login is
  // nothing the person filled in here.
  const begun = step === 2 || picked !== null || agreeT || agreeP;
  useUnfinished(begun, () => leaveForm(clear), {
    hold: creating || verifying,
    text: { title: t.leaveTitle, sub: t.leaveSub, stay: messages.unfinished.stay, leave: messages.unfinished.leave },
  });

  // Like login (owner rule 22/12/2026): from "Send code" on, and once verified, only "Change email" opens the field.
  const emailLocked = busy || waitingCaptcha || (sameEmail && !editing);
  const resending = waitsForCode && !editing;
  const changeEmail = () => {
    setEditing(true);
    setWaitingCaptcha(false);
    requestAnimationFrame(() => emailInput.current?.focus());
  };

  const roleIndex = role ? REGISTER_ROLES.indexOf(role) : 0;
  const roleText = (i: number): readonly [string, string] => [t.roles[i]?.[0] ?? '', t.roles[i]?.[1] ?? ''];
  const nameHint = touched.name && name.trim() !== '' && !nameOk;
  const cityHint = touched.city && city.trim() !== '' && !cityOk;
  const emailHint = touched.email && email.trim() !== '' && !emailFormatOk;

  return (
    <div className={auth.root} data-surface="panel">
      <header className={auth.header}>
        <Brand />
        <div className={auth.headerRight}>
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
            <h2 className={styles.brandTitle}>{t.regTitle}</h2>
            <p className={styles.brandSub}>{t.regSub}</p>
            <ol className={styles.steps}>
              {t.rSteps.map(([title, sub], i) => {
                const done = i < step - 1;
                const now = i === step - 1;
                return (
                  <li key={title} className={styles.stepItem} aria-current={now ? 'step' : undefined}>
                    <span className={`${styles.dot} ${done ? styles.dotDone : now ? styles.dotNow : ''}`}>
                      {done ? '✓' : String(i + 1)}
                    </span>
                    <div>
                      <p className={styles.stepTitle}>{title}</p>
                      <p className={styles.stepState}>{now ? t.stHere : done ? t.stDone : sub}</p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>

        <div className={styles.right}>
          <div className={styles.top}>
            {step === 1 ? (
              <div className={styles.topLinks}>
                <Link href="/login" className={styles.topLink}>
                  <Icon path={BACK} size={13} strokeWidth={2.4} />
                  {t.haveAcc}
                </Link>
                <Link href="/" className={styles.topLink}>
                  <Icon path={SITE} size={14} />
                  {t.backSite}
                </Link>
              </div>
            ) : (
              <div className={styles.topBack}>
                <button type="button" className={styles.backBtn} aria-label={t.back} onClick={() => setStep(1)}>
                  <Icon path={BACK} size={20} />
                </button>
                <Link href="/" className={styles.cancel} onClick={() => void forgetTicket()}>
                  <Icon path="M6 6l12 12M18 6L6 18" size={16} strokeWidth={2.4} />
                  {t.cancelReg}
                </Link>
              </div>
            )}
            {closed ? null : (
              <div className={styles.progress}>
                <div className={styles.bar}>
                  <div className={styles.fill} style={{ width: step === 2 ? '100%' : '50%' }} />
                </div>
                <span className={styles.stepLabel}>{fill(t.stepN, { n: step })}</span>
              </div>
            )}
          </div>

          {closed ? (
            <div className={styles.head} role="status">
              <h1 className={styles.title}>{t.closed[0]}</h1>
              <p className={styles.sub}>{t.closed[1]}</p>
            </div>
          ) : step === 1 ? (
            <>
              <div className={styles.head}>
                <h1 className={styles.title}>{t.who}</h1>
                <p className={styles.sub}>{invite.offer ? (invite.offer.team ? messages.invite.teamFixed : messages.invite.fixedRole) : t.whoSub}</p>
              </div>
              {invite.offer ? <InviteStrip offer={invite.offer} /> : null}
              {invite.asking ? <SkeletonList rows={1} label={messages.common.loading} /> : null}
              <div className={styles.roles} role="radiogroup" aria-label={t.who} hidden={invite.asking}>
                {REGISTER_ROLES.map((id, i) => invite.offer && id !== invite.offer.role ? null : (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={role === id}
                    className={styles.role}
                    onClick={() => {
                      setPicked(id);
                      setConsentErr(false);
                    }}
                  >
                    <span className={styles.roleIcon}>
                      <Icon path={ROLE_ICONS[id]} size={24} strokeWidth={1.8} />
                    </span>
                    <span className={styles.roleLine} />
                    <span className={styles.roleName}>{roleText(i)[0]}</span>
                    <span className={styles.roleSub}>{roleText(i)[1]}</span>
                  </button>
                ))}
              </div>
              <section aria-label={t.cTitle} className={styles.consent}>
                <div className={styles.consentHead}>
                  <span className={styles.shield}>
                    <Icon path={SHIELD} size={22} />
                  </span>
                  <div>
                    <p className={styles.consentTitle}>{t.cTitle}</p>
                    <p className={styles.consentSub}>{t.cSub}</p>
                  </div>
                </div>
                <div className={styles.rule} />
                <div className={styles.agreeRow}>
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={agreeT}
                    aria-label={messages.login.termsTitle}
                    className={styles.boxTap}
                    onClick={() => {
                      setAgreeT((v) => !v);
                      setConsentErr(false);
                    }}
                  >
                    <span className={styles.box}>
                      <Icon path={CHECK} size={14} strokeWidth={3.2} />
                    </span>
                  </button>
                  <div className={styles.agreeText}>
                    <p className={styles.agreeLine}>
                      {t.cTermsPre}
                      <button type="button" className={auth.link} onClick={() => setPolicyOpen('terms')}>
                        {t.cTerms}
                      </button>
                      {t.cTermsPost}
                    </p>
                    <p className={styles.agreeSub}>{t.cTermsSub}</p>
                  </div>
                </div>
                <div className={styles.agreeRow}>
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={agreeP}
                    aria-label={messages.login.privTitle}
                    className={styles.boxTap}
                    onClick={() => {
                      setAgreeP((v) => !v);
                      setConsentErr(false);
                    }}
                  >
                    <span className={styles.box}>
                      <Icon path={CHECK} size={14} strokeWidth={3.2} />
                    </span>
                  </button>
                  <div className={styles.agreeText}>
                    <p className={styles.agreeLine}>
                      {t.cPrivPre}
                      <button type="button" className={auth.link} onClick={() => setPolicyOpen('privacy')}>
                        {t.cPriv}
                      </button>
                      {t.cPrivPost}
                    </p>
                    <p className={styles.agreeSub}>{t.cPrivSub}</p>
                  </div>
                </div>
                {consentErr && !step1Ok ? (
                  <OneLine className={`${auth.error} ${styles.consentError}`}>{role ? t.cNeed : t.whoSub}</OneLine>
                ) : null}
                {error && step === 1 ? <OneLine className={`${auth.error} ${styles.consentError}`}>{error}</OneLine> : null}
              </section>
              <button
                type="button"
                className={`${styles.next} ${step1Ok ? styles.nextReady : ''}`}
                aria-disabled={!step1Ok}
                onClick={toStep2}
              >
                {t.next}
              </button>
            </>
          ) : (
            <form onSubmit={onDetailsSubmit} noValidate className={styles.right}>
              <div className={styles.head}>
                <h1 className={styles.title}>{t.detTitle}</h1>
                <p className={styles.sub}>{t.detSub}</p>
              </div>
              <div className={styles.form}>
                <div>
                  <p className={styles.fieldLabel}>{t.fRole}</p>
                  <div className={styles.fixed}>
                    <span className={styles.fixedIcon}>
                      <Icon path={ROLE_ICONS[role ?? 'customer']} size={20} strokeWidth={1.9} />
                    </span>
                    <span className={styles.fixedText}>
                      <span className={styles.fixedName}>{roleText(roleIndex)[0]}</span>
                      <span className={styles.fixedSub}>{roleText(roleIndex)[1]}</span>
                    </span>
                    <span className={styles.lock}>
                      <Icon path={LOCK} size={14} strokeWidth={2.2} />
                      {t.roleFixed}
                    </span>
                  </div>
                  <p className={styles.note}>{invite.offer ? (invite.offer.team ? messages.invite.teamFixed : messages.invite.fixedRole) : t.roleNote}</p>
                </div>

                <TextField
                  id="fname"
                  label={t.fName}
                  autoComplete="name"
                  placeholder={t.phName}
                  maxLength={LIMITS.fullName}
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setDetErr(false);
                  }}
                  onBlur={() => {
                    setTouched((v) => ({ ...v, name: true }));
                    setArm((n) => n + 1);
                  }}
                  error={nameHint ? t.nameInvalid : undefined}
                />

                <PhoneField
                  id="fphone"
                  label={t.fPhone}
                  help={t.phoneHelp}
                  value={phone}
                  onChange={(digits) => {
                    setPhone(digits);
                    setDetErr(false);
                    if (error === t.phoneTaken) setError(null);
                    if (isIndianMobile(digits)) setArm((n) => n + 1);
                  }}
                />

                <div>
                  <LabelRow
                    action={
                      waitingCaptcha || (sameEmail && !editing)
                        ? { text: messages.otp.changeEmail, disabled: busy || verifying || creating, onClick: changeEmail }
                        : undefined
                    }
                  >
                    <label htmlFor="femail" className={styles.fieldLabel}>
                      {t.email}
                    </label>
                  </LabelRow>
                  <div className={styles.emailRow}>
                    <input
                      id="femail"
                      ref={emailInput}
                      disabled={emailLocked}
                      type="email"
                      inputMode="email"
                      autoComplete="email"
                      data-field
                      placeholder="ramesh@gmail.com"
                      className={styles.input}
                      maxLength={LIMITS.email}
                      aria-invalid={emailHint || undefined}
                      aria-describedby={emailHint ? 'femail-hint' : undefined}
                      value={email}
                      onBlur={() => {
                        setTouched((v) => ({ ...v, email: true }));
                        if (!editing || !sameEmail) return;
                        // Left without a change: locked again, the code / "verified" goes on.
                        setEditing(false);
                        setEmail(knownEmail);
                      }}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        if (knownEmail === null || normalizeEmail(e.target.value) !== normalizeEmail(knownEmail)) setCode('');
                        setDetErr(false);
                        setError(null);
                      }}
                    />
                    {!emailOk ? (
                      <button
                        // Two different buttons: a tap that began on "Send code" (off) can never end as a "Resend".
                        key={resending ? 'resend' : 'send'}
                        type="button"
                        className={`${styles.sendCode} ${emailFormatOk && token !== null ? styles.sendReady : ''}`}
                        // Like login: off until the security check says Success (owner, 17 Dec).
                        disabled={busy || waitingCaptcha || !emailFormatOk || token === null || (waitsForCode && (editing || resendIn > 0))}
                        aria-busy={busy || waitingCaptcha}
                        onClick={onSend}
                      >
                        {resending ? (resendIn > 0 ? fill(messages.otp.resendIn, { s: resendIn }) : messages.otp.resend) : t.sendCode}
                      </button>
                    ) : null}
                  </div>
                  {emailHint ? (
                    <p id="femail-hint" className={auth.fieldHint} aria-live="polite">
                      {messages.otp.emailInvalid}
                    </p>
                  ) : null}
                  {!emailOk ? (
                    <div className={styles.captcha}>
                      <Captcha onToken={setToken} resetKey={captchaKey} />
                    </div>
                  ) : null}
                  {waitsForCode ? (
                    <div className={auth.codeBox}>
                      <label htmlFor="fcode" className={auth.codeLabel}>
                        {messages.otp.enterCode}
                      </label>
                      <div className={auth.codeRow}>
                        <input
                          id="fcode"
                          type="text"
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          data-field
                          ref={codeInput}
                          placeholder="••••••"
                          className={auth.codeInput}
                          value={code}
                          onChange={(e) => {
                            const next = cleanOtpInput(e.target.value);
                            setCode(next);
                            setError(null);
                            if (next.length === 6) void onVerify(next);
                          }}
                        />
                        <button
                          type="submit"
                          className={`${auth.verify} ${code.length === 6 ? auth.verifyReady : ''}`}
                          disabled={verifying || code.length !== 6}
                          aria-busy={verifying}
                        >
                          {messages.otp.verify}
                        </button>
                      </div>
                      <p className={auth.codeNote} role={verifying ? 'status' : undefined}>
                        {verifying ? messages.otp.verifying : messages.otp.codeSentTo}
                      </p>
                    </div>
                  ) : null}
                  {emailOk ? (
                    <p className={styles.mailOk} role="status">
                      <span className={styles.mailOkDot}>
                        <Icon path={CHECK} size={14} strokeWidth={3} />
                      </span>
                      {t.mailOk}
                    </p>
                  ) : null}
                </div>

                <TextField
                  id="fcity"
                  label={t.fCity}
                  autoComplete="address-level2"
                  placeholder={t.phCity}
                  maxLength={LIMITS.city}
                  value={city}
                  onChange={(e) => {
                    setCity(e.target.value);
                    setDetErr(false);
                  }}
                  onBlur={() => {
                    setTouched((v) => ({ ...v, city: true }));
                    setArm((n) => n + 1);
                  }}
                  error={cityHint ? t.cityInvalid : undefined}
                />

                {detErr && !step2Ok && takenText === null ? <OneLine className={auth.error}>{t.detNeed}</OneLine> : null}
                {takenText !== null ? (
                  <div className={auth.noAccount}>
                    <OneLine className={auth.error}>{takenText}</OneLine>
                    {showLogin ? (
                      <Link href="/login" className={auth.register}>
                        {t.goLogin}
                      </Link>
                    ) : null}
                  </div>
                ) : null}
                {error ? <OneLine className={auth.error}>{error}</OneLine> : null}
              </div>
              <button
                type="button"
                className={`${styles.next} ${step2Ok ? styles.nextReady : ''}`}
                aria-disabled={!step2Ok}
                aria-busy={creating}
                onClick={() => void finish()}
              >
                {creating ? t.creating : t.finish}
              </button>
            </form>
          )}
        </div>
      </main>

      {policyOpen ? (
        <PolicyDialog
          kind={policyOpen}
          source={policy}
          onClose={closePolicy}
          onAgree={() => {
            if (policyOpen === 'terms') setAgreeT(true);
            else setAgreeP(true);
            setConsentErr(false);
            setPolicyOpen(null);
          }}
        />
      ) : null}
      <UnfinishedGuard />
    </div>
  );
}
