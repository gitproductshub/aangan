import { cookies } from "next/headers";
import { Brand } from "../../components/Brand";
import { LanguageSwitch } from "../../components/LanguageSwitch";
import { ThemeToggle } from "../../components/ThemeToggle";
import { fillLegal } from "../../i18n/legal";
import { POLICY } from "../../i18n/policy";
import { MESSAGES } from "../../i18n/messages";
import { getPreferences } from "../../lib/preferences.server";
import { PolicyBack } from "./PolicyBack";
import styles from "./PolicyPage.module.css";

/** Terms & Conditions / Privacy Policy as a public page (V3-2): same texts as the locked dialog, in the page language. */
export async function PolicyPage({ kind }: { kind: "terms" | "privacy" }) {
  const { locale } = await getPreferences();
  const m = MESSAGES[locale];
  // The API's login cookie ("__Host-" outside development); httpOnly, so only the server can see that it is there.
  const jar = await cookies();
  const session = jar.has("__Host-aangan_sid") || jar.has("aangan_sid");
  const sections = fillLegal(POLICY[locale][kind]);
  const title = kind === "terms" ? m.login.termsTitle : m.login.privTitle;
  return (
    <div className={styles.root} data-surface="panel">
      <header className={styles.header}>
        <Brand />
        <div className={styles.right}>
          <LanguageSwitch />
          <ThemeToggle />
        </div>
      </header>
      <main className={styles.main}>
        <article className={styles.card}>
          <div className={styles.head}>
            <h1 className={styles.title}>{title}</h1>
            <p className={styles.version}>{m.login.pVer}</p>
          </div>
          <div className={styles.body}>
            {sections.map(([heading, points], i) => (
              <section key={heading} className={styles.section}>
                <h2>{`${i + 1}. ${heading}`}</h2>
                <ul>
                  {points.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </article>
        <PolicyBack
          session={session}
          site={m.login.backSite}
          dashboard={m.panel.backDash}
        />
      </main>
    </div>
  );
}
