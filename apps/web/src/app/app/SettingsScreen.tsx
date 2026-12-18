"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  isEmail,
  isFullName,
  isIndianMobile,
  LIMITS,
} from "@aangan/validation";
import { Button } from "../../components/Button";
import { Captcha } from "../../components/Captcha";
import { EmailField } from "../../components/EmailField";
import { Icon, ICON } from "../../components/icons";
import { OneLine } from "../../components/OneLine";
import { OptionGroup } from "../../components/OptionGroup";
import { PhoneField } from "../../components/PhoneField";
import { usePreferences } from "../../components/PreferencesProvider";
import { SkeletonList } from "../../components/Skeleton";
import { TextField } from "../../components/TextField";
import { useToast } from "../../components/Toast";
import { fill, LOCALE_NAMES, LOCALES } from "../../i18n/config";
import { api } from "../../lib/api";
import { holdLiveLogout } from "../../lib/live";
import { installApp, useCanInstall } from "../../lib/install";
import { otpErrorText } from "../../lib/otp-errors";
import { EmailChangeDialog } from "./EmailChangeDialog";
import { TwoFactorSettings } from "./TwoFactorSettings";
import styles from "./Settings.module.css";

const TRASH =
  "M4 7h16M10 11v6M14 11v6M5 7l1 13a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1l1-13M9 7V4h6v3";
const CHEVRON = "M9 6l6 6l-6 6";
const CHECK = "M5 12l5 5l10-10";

interface Profile {
  fullName: string;
  email: string;
  city: string | null;
  phoneMasked: string | null;
  dataRequestOpen: boolean;
  twoFactor?: { enabled: boolean; forced: boolean };
}
interface Device {
  id: string;
  kind: "PHONE" | "COMPUTER";
  label: string;
  lastSeenAt: string;
  current: boolean;
}

/** "5 min ago" style time without a library: only minutes / hours / days, in the page language. */
function ago(iso: string, locale: string): string {
  const mins = Math.max(
    0,
    Math.round((Date.now() - new Date(iso).getTime()) / 60_000),
  );
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  if (mins < 1) return "";
  if (mins < 60) return rtf.format(-mins, "minute");
  if (mins < 60 * 24) return rtf.format(-Math.round(mins / 60), "hour");
  return rtf.format(-Math.round(mins / (60 * 24)), "day");
}

/**
 * Settings (Common p3-4, V5-27/28): profile, theme (Light / Dark / Auto), text size, language, devices and
 * "log out everywhere", data request, log out, Terms / Privacy, and Delete account (only here, with phone + email +
 * email code). Locked look from Panel-UI-LOCKED (tabSettings); the extra parts use the same card, rows and buttons.
 */
export function SettingsScreen() {
  const canInstall = useCanInstall();
  const {
    messages,
    theme,
    setTheme,
    textSize,
    setTextSize,
    locale,
    setLocale,
  } = usePreferences();
  const t = messages.settings;
  const c = messages.common;
  const router = useRouter();
  const toast = useToast();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [devices, setDevices] = useState<Device[]>([]);
  const [name, setName] = useState("");
  const [city, setCity] = useState("");
  const [touched, setTouched] = useState({ name: false, city: false });
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [delOpen, setDelOpen] = useState(false);
  const [emailOpen, setEmailOpen] = useState(false);

  const load = useCallback(async () => {
    const [p, d] = await Promise.all([
      api<Profile>("/account/profile"),
      api<Device[]>("/account/devices"),
    ]);
    if (p.ok) {
      setProfile(p.data);
      setName(p.data.fullName);
      setCity(p.data.city ?? "");
    }
    if (d.ok) setDevices(d.data);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  if (!profile) return <SkeletonList rows={3} label={c.loading} />;

  const nameOk = isFullName(name);
  const cityOk = city.trim().length >= 2 && city.trim().length <= LIMITS.city;
  const changed =
    name.trim() !== profile.fullName || city.trim() !== (profile.city ?? "");

  const save = async () => {
    setSaving(true);
    setError(null);
    const res = await api("/account/profile", {
      method: "POST",
      body: { fullName: name, city },
    });
    setSaving(false);
    if (!res.ok) return setError(t.saveFail);
    toast(t.saved);
    await load();
    // The header shows the name: ask the panel for the new session.
    window.dispatchEvent(new Event("aangan:profile"));
  };

  const logout = async (path: string) => {
    setBusy(true);
    await api(path, { method: "POST" });
    toast(messages.session.loggedOut);
    router.replace("/login");
  };

  const requestData = async () => {
    setBusy(true);
    const res = await api("/account/data-request", { method: "POST" });
    setBusy(false);
    if (!res.ok) return setError(t.failed);
    toast(t.dataSent);
    setProfile({ ...profile, dataRequestOpen: true });
  };

  return (
    <div className={styles.wrap}>
      <div className={styles.col}>
        <section className={styles.card} aria-label={t.profile}>
          <p className={styles.heading}>{t.profile}</p>
          <div className={styles.fields}>
            <TextField
              label={t.name}
              value={name}
              maxLength={LIMITS.fullName}
              autoComplete="name"
              onChange={(e) => setName(e.target.value)}
              onBlur={() => setTouched((v) => ({ ...v, name: true }))}
              error={touched.name && !nameOk ? t.nameHint : undefined}
            />
            <TextField
              label={t.city}
              value={city}
              maxLength={LIMITS.city}
              autoComplete="address-level2"
              onChange={(e) => setCity(e.target.value)}
              onBlur={() => setTouched((v) => ({ ...v, city: true }))}
              error={touched.city && !cityOk ? t.cityHint : undefined}
            />
            <div className={styles.emailRow}>
              <p className={styles.fixed}>
                {t.email}
                <strong>{profile.email}</strong>
              </p>
              <button
                type="button"
                className={styles.change}
                aria-label={t.emailTitle}
                onClick={() => setEmailOpen(true)}
              >
                {t.emailChange}
              </button>
            </div>
            {profile.phoneMasked ? (
              <p className={styles.fixed}>
                {t.phone}
                <strong>{profile.phoneMasked}</strong>
              </p>
            ) : null}
            <Button
              fullWidth
              disabled={!changed || !nameOk || !cityOk || saving}
              aria-busy={saving}
              onClick={() => void save()}
            >
              {t.save}
            </Button>
          </div>
        </section>

        <section className={styles.card} aria-label={c.theme}>
          <p className={styles.heading}>{c.theme}</p>
          <OptionGroup
            label={c.theme}
            value={theme}
            onChange={setTheme}
            options={[
              { value: "light", label: c.light },
              { value: "dark", label: c.dark },
              { value: "auto", label: c.auto },
            ]}
          />
          <p className={styles.heading}>{c.textSize}</p>
          <OptionGroup
            label={c.textSize}
            value={textSize}
            onChange={setTextSize}
            options={[
              { value: "normal", label: c.textNormal },
              { value: "large", label: c.textLarge },
              { value: "xlarge", label: c.textXLarge },
            ]}
          />
          <p className={styles.heading}>{c.language}</p>
          <div className={styles.rows}>
            {LOCALES.map((l) => (
              <button
                key={l}
                type="button"
                className={styles.row}
                aria-pressed={l === locale}
                onClick={() => setLocale(l)}
              >
                {LOCALE_NAMES[l].label}
                <span className={styles.mark}>{l === locale ? "✓" : ""}</span>
              </button>
            ))}
          </div>
        </section>
      </div>
      <div className={styles.col}>
        {canInstall ? (
          <section className={styles.card} aria-label={messages.system.installTitle}>
            <p className={styles.heading}>{messages.system.installTitle}</p>
            <p className={styles.sub}>{messages.system.installSub}</p>
            <Button fullWidth onClick={() => void installApp()}>
              {messages.system.installButton}
            </Button>
          </section>
        ) : null}
        <section className={styles.card} aria-label={t.devices}>
          <p className={styles.heading}>{t.devices}</p>
          <p className={styles.sub}>{t.devicesSub}</p>
          <div className={styles.rows}>
            {devices.map((d) => (
              <div key={d.id} className={styles.device}>
                <div className={styles.deviceText}>
                  <p className={styles.deviceName}>
                    {d.label ||
                      (d.kind === "PHONE" ? t.kindPhone : t.kindComputer)}
                  </p>
                  <p className={styles.deviceSub}>
                    {d.kind === "PHONE" ? t.kindPhone : t.kindComputer} ·{" "}
                    {fill(t.lastUsed, {
                      t: ago(d.lastSeenAt, locale) || t.justNow,
                    })}
                  </p>
                </div>
                {d.current ? (
                  <span className={styles.badge}>{t.thisDevice}</span>
                ) : null}
              </div>
            ))}
          </div>
          <Button
            variant="outline"
            size="md"
            fullWidth
            className={styles.gap}
            disabled={busy}
            onClick={() => void logout("/account/logout-all")}
          >
            {t.logoutAll}
          </Button>
          <p className={styles.sub} style={{ margin: "8px 0 0" }}>
            {t.logoutAllSub}
          </p>
        </section>

        {profile.twoFactor ? (
          <TwoFactorSettings
            enabled={profile.twoFactor.enabled}
            forced={profile.twoFactor.forced}
            onChanged={() => void load()}
          />
        ) : null}

        <section className={styles.card} aria-label={t.data}>
          <p className={styles.heading}>{t.data}</p>
          <p className={styles.sub}>
            {profile.dataRequestOpen ? t.dataPending : t.dataSub}
          </p>
          <Button
            variant="outline"
            size="md"
            fullWidth
            disabled={busy || profile.dataRequestOpen}
            onClick={() => void requestData()}
          >
            {t.dataBtn}
          </Button>
          <p className={styles.heading}>{t.legal}</p>
          <div className={styles.rows}>
            {(
              [
                ["/terms", t.terms],
                ["/privacy", t.privacy],
              ] as const
            ).map(([href, label]) => (
              <Link
                key={href}
                href={href}
                className={`${styles.row} ${styles.link}`}
              >
                {label}
                <Icon path={CHEVRON} size={16} />
              </Link>
            ))}
          </div>
        </section>

        <section className={styles.card}>
          <button
            type="button"
            className={styles.logout}
            disabled={busy}
            onClick={() => void logout("/auth/logout")}
          >
            {messages.session.logout}
          </button>
          <div className={`${styles.danger} ${styles.gap}`}>
            <div className={styles.dangerText}>
              <p className={styles.dangerTitle}>{t.delAcc}</p>
              <p className={styles.dangerSub}>{t.delSub}</p>
            </div>
            <button
              type="button"
              className={styles.dangerBtn}
              onClick={() => setDelOpen(true)}
            >
              <Icon path={TRASH} size={20} />
              {t.delAcc}
            </button>
          </div>
          {error ? <OneLine className={styles.error}>{error}</OneLine> : null}
        </section>
      </div>

      {delOpen ? <DeleteDialog onClose={() => setDelOpen(false)} /> : null}
      {emailOpen ? (
        <EmailChangeDialog
          current={profile.email}
          onClose={() => setEmailOpen(false)}
          onChanged={() => {
            toast(t.emailDoneT);
            void load();
            // The profile menu shows the email: ask the panel for the new session.
            window.dispatchEvent(new Event("aangan:profile"));
          }}
        />
      ) : null}
    </div>
  );
}

/** The locked "Delete account" dialog: phone + email + the 6-digit code from the email, then "Delete my account". */
function DeleteDialog({ onClose }: { onClose: () => void }) {
  const { messages, locale } = usePreferences();
  const t = messages.settings;
  const router = useRouter();
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [captchaKey, setCaptchaKey] = useState(0);
  const [resendIn, setResendIn] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  // Holds the live line's logout while "Delete request sent" is on screen; released when the dialog goes away.
  const hold = useRef<(() => void) | null>(null);
  useEffect(() => () => hold.current?.(), []);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) =>
      e.key === "Escape" && !done && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose, done]);
  useEffect(() => {
    if (resendIn <= 0) return;
    const id = window.setTimeout(() => setResendIn((n) => n - 1), 1000);
    return () => window.clearTimeout(id);
  }, [resendIn]);

  const phoneOk = isIndianMobile(phone);
  const emailOk = isEmail(email);
  const ready = phoneOk && emailOk && sent && code.length === 6;

  const send = async () => {
    if (!emailOk || token === null) return;
    setBusy(true);
    setError(null);
    const res = await api<{ resendAfterSeconds: number }>("/otp/email/send", {
      method: "POST",
      body: {
        email: email.trim(),
        purpose: "account_delete",
        locale,
        captchaToken: token,
      },
    });
    setBusy(false);
    setToken(null);
    setCaptchaKey((k) => k + 1);
    if (!res.ok) {
      if (res.error.code === "OTP_TOO_SOON")
        setResendIn(res.error.retryAfterSeconds ?? 30);
      return setError(otpErrorText(messages.otp, res));
    }
    setSent(true);
    setResendIn(res.data.resendAfterSeconds);
  };

  const remove = async () => {
    if (!ready) return setError(t.delNeed);
    setBusy(true);
    setError(null);
    const verified = await api<{ proof: string }>("/otp/email/verify", {
      method: "POST",
      body: { email: email.trim(), purpose: "account_delete", code },
    });
    if (!verified.ok) {
      setBusy(false);
      setCode("");
      return setError(otpErrorText(messages.otp, verified));
    }
    // The "Delete request sent" message stays until OK, even though the live line says the login ended.
    hold.current = holdLiveLogout();
    const res = await api("/account/delete", {
      method: "POST",
      body: { phone, email: email.trim(), proof: verified.data.proof },
    });
    setBusy(false);
    if (!res.ok) {
      hold.current?.();
      const code = (res.error as { code?: string }).code;
      return setError(
        code === "DELETE_DETAILS_WRONG"
          ? t.wrongDetails
          : code === "DELETE_NOT_ALLOWED"
            ? t.delNotAllowed
            : t.failed,
      );
    }
    setDone(true);
  };

  return (
    <div className={styles.backdrop}>
      <section
        role="dialog"
        aria-modal="true"
        aria-label={t.delAcc}
        className={styles.dialog}
      >
        <div className={styles.dHead}>
          <span className={styles.dIcon}>
            <Icon path={TRASH} size={20} />
          </span>
          <h2 className={styles.dTitle}>{t.delAcc}</h2>
          {done ? null : (
            <button
              ref={closeRef}
              type="button"
              className={styles.dClose}
              aria-label={t.delCancel}
              onClick={onClose}
            >
              <Icon path={ICON.close} size={20} strokeWidth={2.2} />
            </button>
          )}
        </div>
        {done ? (
          <div className={styles.done}>
            <span className={styles.doneIcon}>
              <Icon path={CHECK} size={28} strokeWidth={2.6} />
            </span>
            <p className={styles.doneTitle}>{t.delDoneT}</p>
            <p className={styles.doneSub}>{t.delDoneS}</p>
            <button
              type="button"
              className={styles.doneBtn}
              onClick={() => {
                hold.current?.();
                router.replace("/login");
              }}
            >
              {t.delOk}
            </button>
          </div>
        ) : (
          <div className={styles.dBody}>
            <p className={styles.warn}>{t.delWarn}</p>
            <p className={styles.how}>{t.delHow}</p>
            <PhoneField label={t.phone} value={phone} onChange={setPhone} />
            <div className={styles.sendRow}>
              <EmailField label={t.email} value={email} onChange={setEmail} />
              <button
                type="button"
                className={styles.send}
                data-ready={emailOk && token !== null && resendIn <= 0}
                disabled={busy || !emailOk || token === null || resendIn > 0}
                onClick={() => void send()}
              >
                {resendIn > 0
                  ? fill(messages.otp.resendIn, { s: resendIn })
                  : sent
                    ? messages.otp.resend
                    : t.sendCode}
              </button>
            </div>
            <Captcha onToken={setToken} resetKey={captchaKey} />
            {sent ? (
              <div className={styles.codeBox}>
                <TextField
                  label={t.enterCode}
                  value={code}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  placeholder="••••••"
                  help={t.codeSentTo}
                  onChange={(e) =>
                    setCode(e.target.value.replace(/\D/g, "").slice(0, 6))
                  }
                />
              </div>
            ) : null}
            {error ? <OneLine>{error}</OneLine> : null}
            <div className={styles.actions}>
              <button type="button" className={styles.cancel} onClick={onClose}>
                {t.delCancel}
              </button>
              <button
                type="button"
                className={styles.delete}
                data-ready={ready}
                disabled={busy || !ready}
                onClick={() => void remove()}
              >
                {t.delBtn}
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
