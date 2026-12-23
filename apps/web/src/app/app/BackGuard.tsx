'use client';

import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { usePreferences } from '../../components/PreferencesProvider';
import { isFirstScreen, markFirstScreen, standOnTop } from '../../lib/panel-back';
import { useLogout } from './useLogout';

/**
 * Every logged-in screen, every role (owner rule 23/12/2026): Back (browser, Android button or gesture) goes back screen
 * by screen; on the last one it asks "Log out?" instead of showing the login card. Only "Yes" logs out.
 */
export function BackGuard() {
  const { messages } = usePreferences();
  const t = messages.session;
  const { logout } = useLogout();
  const [asking, setAsking] = useState(false);
  const stay = useCallback(() => setAsking(false), []);

  useLayoutEffect(() => markFirstScreen(), []);
  useEffect(() => {
    const onPop = (e: PopStateEvent) => {
      if (!isFirstScreen(e.state)) return;
      standOnTop();
      setAsking(true);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  return asking ? <ConfirmDialog title={t.askTitle} sub={t.askSub} stay={t.askNo} leave={t.askYes} onStay={stay} onLeave={logout} /> : null;
}
