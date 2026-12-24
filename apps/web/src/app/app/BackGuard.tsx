'use client';

import { useCallback, useState } from 'react';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { usePreferences } from '../../components/PreferencesProvider';
import { useUnfinishedQuestion } from '../../lib/unfinished';
import { useBackGuard } from '../../lib/useBackGuard';
import { useLogout } from './useLogout';

/**
 * Every logged-in screen, every role (owner rule 23/12/2026): Back (browser, Android button or gesture) goes back screen
 * by screen; on the last one it asks "Log out?" instead of showing the login card. Only "Yes" logs out; Back while the
 * question is open changes nothing.
 */
export function BackGuard() {
  const { messages } = usePreferences();
  const t = messages.session;
  const { logout } = useLogout();
  const [asking, setAsking] = useState(false);
  const stay = useCallback(() => setAsking(false), []);
  const ask = useCallback(() => setAsking(true), []);
  useBackGuard('panel', asking, ask);

  return asking ? <ConfirmDialog title={t.askTitle} sub={t.askSub} stay={t.askNo} leave={t.askYes} onStay={stay} onLeave={logout} /> : null;
}

/** Back in the middle of work, every role (owner rule 24/12/2026): "Cancel this work?". No = everything stays as it was. */
export function UnfinishedGuard() {
  const { unfinished } = usePreferences().messages;
  const { question, stay, leave } = useUnfinishedQuestion();
  const t = question?.text ?? unfinished;
  return question ? <ConfirmDialog title={t.title} sub={t.sub} stay={t.stay} leave={t.leave} onStay={stay} onLeave={leave} /> : null;
}
