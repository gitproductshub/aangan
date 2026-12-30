import { cookies } from "next/headers";
import { Brand } from "../../components/Brand";
import { LanguageSwitch } from "../../components/LanguageSwitch";
import { ThemeToggle } from "../../components/ThemeToggle";
import { readPolicy } from "../../lib/policy.server";
import { getPreferences } from "../../lib/preferences.server";
import { readTexts } from "../../lib/texts.server";
import { PolicyBack } from "./PolicyBack";
import { PolicyText } from "./PolicyText";
import styles from "./PolicyPage.module.css";

/** Terms & Conditions / Privacy Policy as a public page (V3-2): the live texts, in the page language. */
export async function PolicyPage({ kind }: { kind: "terms" | "privacy" }) {
  const { locale } = await getPreferences();
  const m = await readTexts(locale);
  // The API's login cookie ("__Host-" outside development); httpOnly, so only the server can see that it is there.
  const jar = await cookies();
  const session = jar.has("__Host-aangan_sid") || jar.has("aangan_sid");
  const initial = await readPolicy(locale);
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
        <PolicyText kind={kind} initial={initial} />
        <PolicyBack
          session={session}
          site={m.login.backSite}
          dashboard={m.panel.backDash}
        />
      </main>
    </div>
  );
}
