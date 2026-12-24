'use client';

import { useRouter } from 'next/navigation';
import { useCallback } from 'react';
import { useUnfinishedQuestion } from '../lib/unfinished';
import { ConfirmDialog } from './ConfirmDialog';
import { usePreferences } from './PreferencesProvider';

/**
 * Back in the middle of work, every role (owner rule 24/12/2026): "Cancel this work?". No = everything stays as it was. Once on
 * every page where something can be open or half-filled: the panel (`AppGate`), login and registration.
 */
export function UnfinishedGuard() {
  const { unfinished } = usePreferences().messages;
  const router = useRouter();
  const open = useCallback((path: string) => router.push(path), [router]);
  const { question, stay, leave } = useUnfinishedQuestion(open);
  const t = question?.text ?? unfinished;
  return question ? <ConfirmDialog title={t.title} sub={t.sub} stay={t.stay} leave={t.leave} onStay={stay} onLeave={leave} /> : null;
}
