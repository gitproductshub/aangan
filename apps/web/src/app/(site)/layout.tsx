import type { ReactNode } from 'react';
import { cookies } from 'next/headers';
import { NOTICE_COOKIE } from '../../lib/preferences';
import { hiddenLinks } from '../../lib/features';
import { loggedIn, readContact, readOff } from '../../lib/site.server';
import { CookieNotice } from './_site/CookieNotice';
import { SiteFooter } from './_site/SiteFooter';
import { SiteBar, SiteHeader } from './_site/SiteHeader';
import styles from './_site/Site.module.css';

/** The frame of the public website (Part 4): header, footer and the bar at the end of a phone's screen. */
export default async function SiteLayout({ children }: { children: ReactNode }) {
  const [known, contact, jar, off] = [await loggedIn(), await readContact(), await cookies(), await readOff()];
  const hidden = hiddenLinks(off);
  return (
    <div className={styles.root} data-surface="site">
      {hidden ? <style>{hidden}</style> : null}
      <SiteHeader loggedIn={known} />
      <main className={styles.main}>{children}</main>
      <SiteFooter loggedIn={known} contact={contact} />
      {jar.has(NOTICE_COOKIE) ? null : <CookieNotice />}
      <SiteBar />
    </div>
  );
}
