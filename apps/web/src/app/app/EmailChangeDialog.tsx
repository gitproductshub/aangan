"use client";

import { useEffect, useRef, useState } from "react";
import { cleanOtpInput, isEmail, normalizeEmail } from "@aangan/validation";
import { Button } from "../../components/Button";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { EmailField } from "../../components/EmailField";
import { Icon, ICON } from "../../components/icons";
import { LabelLink } from "../../components/LabelRow";
import { OneLine } from "../../components/OneLine";
import { usePreferences } from "../../components/PreferencesProvider";
import { TextField } from "../../components/TextField";
import { fill } from "../../i18n/config";
import { api, type ApiResult } from "../../lib/api";
import { otpErrorText } from "../../lib/otp-errors";
import { useScrollLock } from "../../lib/useScrollLock";
import { useUnfinished } from "../../lib/unfinished";
import styles from "./Settings.module.css";

const MAIL = "M4 6h16v12H4zM4 7l8 6l8-6";
const CHECK = "M5 12l5 5l10-10";

type Step = "old" | "new" | "done";
const CODE_ID = "email-change-code";
const NEW_ID = "email-change-new";
const focusCode = () => document.getElementById(CODE_ID)?.focus();
type Sent = { resendAfterSeconds: number };

/**
 * Email change (V5-24 "email badalne se pehle purane email par OTP", owner 18 Dec, Phase 1.11e). Step 1: a code to the
 * current email. Step 2: the new email + a code to it. Then the email changes and the old email gets "Not you? Lock".
 * Same dialog look as Delete account, in the brand colour. Closing half-way asks first (owner rule 16 Dec, like login).
 */
export function EmailChangeDialog({
  current,
  onClose,
  onChanged,
}: {
  current: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { messages, locale } = usePreferences();
  const t = messages.settings;
  const [step, setStep] = useState<Step>("old");
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  const [oldProof, setOldProof] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  // "Edit email" pressed: the field is open; its code stays good until another email is typed (owner, 23/12/2026).
  const [editing, setEditing] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [changedTo, setChangedTo] = useState("");
  const closeRef = useRef<HTMLButtonElement>(null);
  const working = useRef(false);

  // Half-way = a code was asked for. Before that (or when done) closing needs no question.
  const halfWay = step === "new" || (step === "old" && sent);
  const close = () => (halfWay ? setAsking(true) : onClose());
  const finish = () => {
    onChanged();
    onClose();
  };

  useScrollLock();
  useUnfinished(true, step === "done" ? finish : onClose, {
    hold: busy || asking,
    over: step === "done",
    text: halfWay
      ? { title: t.emailStopT, sub: t.emailStopS, stay: t.emailStay, leave: t.emailStop }
      : undefined,
  });
  useEffect(() => {
    closeRef.current?.focus();
  }, []);
  useEffect(() => {
    if (asking) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (step === "done") finish();
      else close();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });
  useEffect(() => {
    if (resendIn <= 0) return;
    const id = window.setTimeout(() => setResendIn((n) => n - 1), 1000);
    return () => window.clearTimeout(id);
  }, [resendIn]);

  const fail = (res: Extract<ApiResult<unknown>, { ok: false }>) => {
    const c = res.error.code;
    if (c === "EMAIL_CHANGE_RESTART") {
      // Step 1 is too old or used: back to the start, nothing half-done stays.
      setStep("old");
      setSent(false);
      setOldProof(null);
      setSentTo(null);
      setEditing(false);
      setCode("");
      setResendIn(0);
      return setError(t.emailRestart);
    }
    if (c === "EMAIL_SAME") return setError(t.emailSame);
    if (c === "EMAIL_TAKEN") return setError(t.emailTaken);
    if (c === "OTP_TOO_SOON") setResendIn(res.error.retryAfterSeconds ?? 30);
    if (c === "OTP_WRONG" || c === "OTP_EXPIRED" || c === "OTP_LOCKED") {
      // Wrong / expired code (V5-28 small fix): empty box, cursor back in it.
      setCode("");
      focusCode();
    }
    setError(otpErrorText(messages.otp, res));
  };

  const sendOld = async () => {
    setBusy(true);
    setError(null);
    const res = await api<Sent>("/account/email/send-old", {
      method: "POST",
      body: { locale },
    });
    setBusy(false);
    if (!res.ok) return fail(res);
    setSent(true);
    setResendIn(res.data.resendAfterSeconds);
    window.setTimeout(focusCode, 0);
  };

  const verifyOld = async (value: string) => {
    if (working.current || value.length !== 6) return;
    working.current = true;
    setBusy(true);
    setError(null);
    const res = await api<{ oldProof: string }>("/account/email/verify-old", {
      method: "POST",
      body: { code: value },
    });
    working.current = false;
    setBusy(false);
    if (!res.ok) return fail(res);
    setOldProof(res.data.oldProof);
    setCode("");
    setResendIn(0);
    setStep("new");
  };

  const sameAsNow =
    isEmail(email) && normalizeEmail(email.trim()) === normalizeEmail(current);
  const emailOk = isEmail(email) && !sameAsNow;
  const waitsForCode =
    sentTo !== null && normalizeEmail(email) === normalizeEmail(sentTo);
  const resending = waitsForCode && !editing;
  // The same email never gets another code by "Send code"; "Resend" waits its 30 seconds.
  const sendOff = waitsForCode && (editing || resendIn > 0);

  const sendNew = async () => {
    if (!oldProof || !emailOk) return;
    setBusy(true);
    setError(null);
    const to = email.trim();
    const res = await api<Sent>("/account/email/send-new", {
      method: "POST",
      body: { email: to, oldProof, locale },
    });
    setBusy(false);
    if (!res.ok) return fail(res);
    setSentTo(to);
    setEditing(false);
    setCode("");
    setResendIn(res.data.resendAfterSeconds);
    window.setTimeout(focusCode, 0);
  };

  // Like login (owner rule 22/12/2026): from "Send code" on, only "Edit email" opens the new email again.
  const editEmail = () => {
    setEditing(true);
    window.setTimeout(() => document.getElementById(NEW_ID)?.focus(), 0);
  };

  const confirm = async (value: string) => {
    if (working.current || !oldProof || !sentTo || value.length !== 6) return;
    working.current = true;
    setBusy(true);
    setError(null);
    const res = await api<{ email: string }>("/account/email/confirm", {
      method: "POST",
      body: { email: sentTo, oldProof, code: value },
    });
    working.current = false;
    setBusy(false);
    if (!res.ok) return fail(res);
    setChangedTo(res.data.email);
    setStep("done");
  };

  // The code box of the step: a full code goes on by itself (owner rule 16 Dec), the button still works.
  const codeField = (help: string, onFull: (v: string) => void) => (
    <div className={styles.codeBox}>
      <TextField
        id={CODE_ID}
        label={t.enterCode}
        value={code}
        inputMode="numeric"
        autoComplete="one-time-code"
        placeholder="••••••"
        help={help}
        onChange={(e) => {
          const next = cleanOtpInput(e.target.value);
          setCode(next);
          setError(null);
          if (next.length === 6) void onFull(next);
        }}
      />
    </div>
  );

  /** "Send code", then "Resend in 30s", then "Resend" (per step: `done` = a code of this step went out). */
  const resendLabel = (done: boolean) =>
    resendIn > 0
      ? fill(messages.otp.resendIn, { s: resendIn })
      : done
        ? messages.otp.resend
        : t.sendCode;

  return (
    <div className={styles.backdrop}>
      <section
        role="dialog"
        aria-modal="true"
        aria-label={t.emailTitle}
        className={`${styles.dialog} ${styles.brandDialog}`}
      >
        <div className={styles.dHead}>
          <span className={styles.dIcon}>
            <Icon path={MAIL} size={20} />
          </span>
          <h2 className={styles.dTitle}>{t.emailTitle}</h2>
          {step === "done" ? null : (
            <button
              ref={closeRef}
              type="button"
              className={styles.dClose}
              aria-label={t.delCancel}
              onClick={close}
            >
              <Icon path={ICON.close} size={20} strokeWidth={2.2} />
            </button>
          )}
        </div>

        {step === "done" ? (
          <div className={styles.done}>
            <span className={styles.doneIcon}>
              <Icon path={CHECK} size={28} strokeWidth={2.6} />
            </span>
            <p className={styles.doneTitle}>{t.emailDoneT}</p>
            <p className={styles.doneSub}>
              {fill(t.emailDoneS, { email: changedTo })}
            </p>
            <button type="button" className={styles.doneBtn} onClick={finish}>
              {t.delOk}
            </button>
          </div>
        ) : step === "old" ? (
          <div className={styles.dBody}>
            <p className={styles.how}>
              {t.emailHowOld}
              <strong className={styles.howEmail}>{current}</strong>
            </p>
            <Button
              variant={sent ? "outline" : "primary"}
              size="md"
              fullWidth
              disabled={busy || resendIn > 0}
              onClick={() => void sendOld()}
            >
              {resendLabel(sent)}
            </Button>
            {sent ? codeField(t.codeSentOld, verifyOld) : null}
            {error ? <OneLine>{error}</OneLine> : null}
            <div className={styles.actions}>
              <button type="button" className={styles.cancel} onClick={close}>
                {t.delCancel}
              </button>
              <Button
                className={styles.grow}
                size="md"
                disabled={busy || !sent || code.length !== 6}
                onClick={() => void verifyOld(code)}
              >
                {t.emailNext}
              </Button>
            </div>
          </div>
        ) : (
          <div className={styles.dBody}>
            <p className={styles.checked}>
              <Icon path={CHECK} size={16} strokeWidth={2.6} />
              {t.emailOldOk}
            </p>
            <p className={styles.how}>{t.emailHowNew}</p>
            <div className={styles.sendRow}>
              <EmailField
                id={NEW_ID}
                label={t.emailNew}
                disabled={busy || resending}
                value={email}
                onChange={(v) => {
                  setEmail(v);
                  setError(null);
                  if (sentTo && normalizeEmail(v) !== normalizeEmail(sentTo))
                    setCode("");
                }}
                onBlur={() => {
                  if (!editing || !waitsForCode) return;
                  // Left without a change: locked again, the code already sent goes on.
                  setEditing(false);
                  setEmail(sentTo);
                }}
                error={sameAsNow ? t.emailSame : undefined}
              />
              <button
                // Two different buttons: a tap that began on "Send code" (off) can never end as a "Resend".
                key={resending ? "resend" : "send"}
                type="button"
                className={styles.send}
                data-ready={emailOk && !sendOff}
                disabled={busy || !emailOk || sendOff}
                onClick={() => void sendNew()}
              >
                {resending ? resendLabel(true) : t.sendCode}
              </button>
              {resending ? (
                <LabelLink
                  className={styles.editLink}
                  text={t.emailEdit}
                  disabled={busy}
                  onClick={editEmail}
                />
              ) : null}
            </div>
            {waitsForCode ? codeField(t.codeSentNew, confirm) : null}
            {error ? <OneLine>{error}</OneLine> : null}
            <div className={styles.actions}>
              <button type="button" className={styles.cancel} onClick={close}>
                {t.delCancel}
              </button>
              <Button
                className={styles.grow}
                size="md"
                disabled={busy || !waitsForCode || code.length !== 6}
                onClick={() => void confirm(code)}
              >
                {t.emailBtn}
              </Button>
            </div>
          </div>
        )}
      </section>
      {asking ? (
        <ConfirmDialog
          title={t.emailStopT}
          sub={t.emailStopS}
          stay={t.emailStay}
          leave={t.emailStop}
          onStay={() => setAsking(false)}
          onLeave={onClose}
        />
      ) : null}
    </div>
  );
}
