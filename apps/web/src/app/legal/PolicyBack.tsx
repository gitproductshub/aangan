"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import styles from "./PolicyPage.module.css";

/**
 * Under Terms / Privacy (owner, 23/12/2026): a logged-in member goes back to the own dashboard, a visitor to the website.
 * `session` = the browser sent a login cookie, so the right words show at once; the server then says if it still works.
 */
export function PolicyBack({
  session,
  site,
  dashboard,
}: {
  session: boolean;
  site: string;
  dashboard: string;
}) {
  const [loggedIn, setLoggedIn] = useState(session);
  useEffect(() => {
    if (!session) return;
    let active = true;
    void api<{ member: object | null }>("/auth/session").then((res) => {
      if (active && res.ok && !res.data.member) setLoggedIn(false);
    });
    return () => {
      active = false;
    };
  }, [session]);
  return (
    <Link className={styles.back} href={loggedIn ? "/app" : "/"}>
      {loggedIn ? dashboard : site}
    </Link>
  );
}
