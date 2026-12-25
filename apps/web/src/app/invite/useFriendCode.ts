'use client';

import { type RefObject, useEffect, useRef } from 'react';
import { cleanInviteInput, isInviteCode } from '@aangan/validation';

const KEEP = 'aangan-friend';

/** /register?ref=CODE: whose "Invite friends" link was opened. Kept in this tab, because "Continue with Google" leaves the page. */
export function useFriendCode(): RefObject<string | null> {
  const code = useRef<string | null>(null);
  useEffect(() => {
    const here = cleanInviteInput(new URL(window.location.href).searchParams.get('ref'));
    try {
      if (isInviteCode(here)) sessionStorage.setItem(KEEP, here);
      code.current = isInviteCode(here) ? here : sessionStorage.getItem(KEEP);
    } catch {
      // Storage is off: only the address counts.
      code.current = isInviteCode(here) ? here : null;
    }
  }, []);
  return code;
}
