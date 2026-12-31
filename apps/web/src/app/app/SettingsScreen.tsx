"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { Button } from "../../components/Button";
import { Icon } from "../../components/icons";
import { OptionGroup } from "../../components/OptionGroup";
import { usePreferences } from "../../components/PreferencesProvider";
import { Switch } from "../../components/Switch";
import { LOCALE_NAMES, LOCALES } from "../../i18n/config";
import { api } from "../../lib/api";
import { installApp, useCanInstall } from "../../lib/install";
import { useRefresh } from "./_admin/useRefresh";
import { useMember } from "./member-context";
import styles from "./Settings.module.css";
import { useLogout } from "./useLogout";

/** How many requests wait for an answer (0 for somebody who may not answer them). */
function useWaiting(may: boolean, path: string): number {
  const [waiting, setWaiting] = useState(0);
  const load = useCallback(async () => {
    if (!may) return;
    const res = await api<{ total: number }>(`/admin/${path}?limit=10`);
    if (res.ok) setWaiting(res.data.total);
  }, [may, path]);
  useRefresh(load);
  return waiting;
}
const withCount = (label: string, n: number) => (n > 0 ? `${label} (${n})` : label);

const CHEVRON = "M9 6l6 6l-6 6";

/**
 * Settings (Common p3-4, V5-27/28): how the app looks on this device: theme (Light / Dark / Auto), text size, Lite mode (less data), language,
 * install; Terms / Privacy and Log out. The member's own account is in Manage account (owner, 23/12/2026). Locked look
 * from Panel-UI-LOCKED (tabSettings); the extra parts use the same card, rows and buttons.
 */
export function SettingsScreen() {
  const canInstall = useCanInstall();
  // Super Admin changes the two texts himself (owner, 23/12/2026).
  const { role, rights, house } = useMember();
  const isAdmin = role === "SUPER_ADMIN";
  const {
    messages,
    theme,
    setTheme,
    textSize,
    setTextSize,
    lite,
    setLite,
    locale,
    setLocale,
  } = usePreferences();
  const t = messages.settings;
  const c = messages.common;
  const { logout, leaving } = useLogout();
  const mayPhones = isAdmin || (rights?.includes("members.phone") ?? false);
  const mayRera = isAdmin || (rights?.includes("verify.rera") ?? false);
  const mayShops = isAdmin || (rights?.includes("verify.vendor") ?? false);
  const phones = useWaiting(mayPhones, "phone-changes");
  const rera = useWaiting(mayRera, "rera");
  const shops = useWaiting(mayShops, "shops");
  const requests = [
    ...(mayPhones ? [["/app/settings/phones", withCount(messages.control.phones, phones)] as const] : []),
    ...(mayRera ? [["/app/settings/rera", withCount(messages.control.rera, rera)] as const] : []),
    ...(mayShops ? [["/app/settings/shops", withCount(messages.control.shops, shops)] as const] : []),
  ];
  // Staff see only what their staff role opens.
  const control = isAdmin
    ? ([
        ["/app/settings/plans", messages.control.plans],
        ["/app/settings/payment", messages.control.payment],
        ["/app/settings/demo", messages.control.demo],
        ...requests,
        ["/app/settings/locker", messages.control.locker],
        ["/app/settings/lists", messages.control.lists],
        ["/app/settings/listings", messages.control.listings],
        ["/app/projects", messages.control.projects],
        ["/app/settings/map", messages.control.maps],
        ["/app/agreements", messages.control.agreements],
        ["/app/settings/agreements", messages.control.agreementRules],
        ["/app/settings/support", messages.control.support],
        ["/app/settings/help", messages.control.help],
        ["/app/settings/words", messages.control.words],
        ["/app/settings/features", messages.control.features],
        ["/app/settings/news", messages.control.news],
        ["/app/settings/branding", messages.control.branding],
        ["/app/settings/website", messages.control.website],
        ["/app/settings/texts", messages.control.texts],
        ["/app/settings/messages", messages.control.messages],
        ["/app/settings/login", messages.control.login],
        ["/app/settings/watch", messages.control.watch],
        ["/app/settings/emergency", messages.control.emergency],
        ["/app/settings/broker-data", messages.control.brokerData],
        ["/app/settings/security", messages.control.security],
        ["/app/settings/staff", messages.control.staff],
        ["/app/settings/team", messages.control.team],
        ["/app/settings/deletions", messages.control.deletions],
        ["/app/settings/activity", messages.control.activity],
        ["/app/settings/download", messages.control.download],
        ["/app/settings/file", messages.control.file],
      ] as const)
    : requests;

  const themeCard = (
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
      <p className={styles.heading}>{t.lite}</p>
      <Switch label={t.liteLess} on={lite} onText={messages.security.on} offText={messages.security.off} onChange={setLite} />
      <p className={styles.sub}>{t.liteSub}</p>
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
  );
  const controlCard =
    control.length > 0 ? (
      <section className={styles.card} aria-label={messages.control.title}>
        <p className={styles.heading}>{messages.control.title}</p>
        <div className={styles.rows}>
          {control.map(([href, label]) => (
            <Link key={href} href={href} className={`${styles.row} ${styles.link}`}>
              {label}
              <Icon path={CHEVRON} size={16} />
            </Link>
          ))}
        </div>
      </section>
    ) : null;

  // Super Admin (owner, 24/12/2026): "Aangan control" stands first and the theme card in its old place. Phone: control, legal,
  // theme; everybody else keeps the order of before.
  return (
    <div className={`${styles.wrap} ${isAdmin ? styles.adminOrder : ""}`}>
      <div className={styles.col}>
        {isAdmin ? controlCard : themeCard}
      </div>
      <div className={styles.col}>
        {canInstall ? (
          <section className={`${styles.card} ${styles.install}`} aria-label={messages.system.installTitle}>
            <p className={styles.heading}>{messages.system.installTitle}</p>
            <p className={styles.sub}>{messages.system.installSub}</p>
            <Button fullWidth onClick={() => void installApp()}>
              {messages.system.installButton}
            </Button>
          </section>
        ) : null}
        {/* What he hears, and on which phone (Phase 10.1). */}
        {house ? null : <section className={styles.card} aria-label={messages.news.title}>
          <p className={styles.heading}>{messages.news.title}</p>
          <div className={styles.rows}>
            <Link href="/app/notifications/choose" className={`${styles.row} ${styles.link}`}>
              {messages.news.choose}
              <Icon path={CHEVRON} size={16} />
            </Link>
          </div>
        </section>}
        <section className={styles.card} aria-label={t.legal}>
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
            {isAdmin ? (
              <Link
                href="/app/settings/policy"
                className={`${styles.row} ${styles.link}`}
              >
                {messages.policyEdit.edit}
                <Icon path={CHEVRON} size={16} />
              </Link>
            ) : null}
          </div>
        </section>

        {isAdmin ? themeCard : controlCard}

        <section className={`${styles.card} ${styles.out}`}>
          <button
            type="button"
            className={styles.logout}
            disabled={leaving}
            onClick={logout}
          >
            {messages.session.logout}
          </button>
        </section>
      </div>
    </div>
  );
}
