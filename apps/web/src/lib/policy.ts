'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { PolicySide } from '@aangan/validation';
import { usePreferences } from '../components/PreferencesProvider';
import { fill, type Locale } from '../i18n/config';
import type { Messages } from '../i18n/messages';
import { api } from './api';
import { dateText } from './date';

/** The live Terms & Conditions and Privacy Policy in one language (GET /policy). */
export interface LivePolicy {
  number: number;
  /** What the consent record keeps. */
  version: string;
  /** "2026-12-23". */
  publishedOn: string;
  terms: PolicySide[];
  privacy: PolicySide[];
}
export interface PolicySource {
  /** null = still loading (or `failed`). */
  policy: LivePolicy | null;
  failed: boolean;
  load: () => Promise<LivePolicy | null>;
}
export type PolicyInLanguage = { locale: Locale; policy: LivePolicy };

/** "Version 3 · 23/12/2026". */
export function policyVersionText(m: Messages, v: { number: number; publishedOn: string }): string {
  // Noon, so the day is the same on the server and in every browser.
  return fill(m.login.pVer, { n: v.number, d: dateText(`${v.publishedOn}T12:00:00`) });
}

/** The live policy in the page language, loaded when `on` (Super Admin can change it any day). `initial`: the server had it already. */
export function usePolicy(on: boolean, initial: PolicyInLanguage | null = null): PolicySource {
  const { locale } = usePreferences();
  const [got, setGot] = useState(initial);
  const [failed, setFailed] = useState(false);
  const latest = useRef(0);
  const load = useCallback(async () => {
    const mine = ++latest.current;
    setFailed(false);
    const res = await api<LivePolicy>(`/policy?locale=${locale}`);
    const policy = res.ok && Array.isArray(res.data.terms) ? res.data : null;
    if (mine === latest.current) {
      if (policy) setGot({ locale, policy });
      setFailed(!policy);
    }
    return policy;
  }, [locale]);
  const here = got?.locale === locale;
  useEffect(() => {
    if (on && !here) void load();
  }, [on, here, load]);
  return { policy: here ? got.policy : null, failed, load };
}
