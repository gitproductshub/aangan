import { useState } from 'react';
import { api, newKey } from './api';
import { OWN_VERSION } from './app-version';
import type { AccountRole } from './panel-nav';

const MEMBERS: AccountRole[] = ['CUSTOMER', 'BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR'];

/** A crash of the page has a number in any case: the one of the server, or one made here. The same one goes to the alert. */
export const useErrorId = (digest: string | undefined): string => useState(() => digest ?? newKey().replace(/-/g, '').slice(0, 10))[0];

/** "Send to support" of the error screens: a member gets a ticket with one tap, everybody else the contact form with the number of the error (Common p4; Phase 9.2). */
export function useTellSupport(errorId: string, words: string) {
  const [state, setState] = useState<'open' | 'busy' | 'failed' | { number: number }>('open');
  const tell = async () => {
    setState('busy');
    const session = await api<{ member: { role: AccountRole } | null }>('/auth/session');
    if (!session.ok) return setState('failed');
    if (!session.data.member || !MEMBERS.includes(session.data.member.role)) return window.location.replace(`/about?error=${errorId}#contact`);
    const res = await api<{ number: number }>('/my-tickets', { method: 'POST', body: { category: 'OTHER', words, page: window.location.pathname, errorCode: errorId, appVersion: OWN_VERSION.version, fromError: true } });
    setState(res.ok ? { number: res.data.number } : 'failed');
  };
  return { state, tell };
}
