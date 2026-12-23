'use client';

import { usePreferences } from '../../../components/PreferencesProvider';
import { Choices } from './Choices';

/** Publishing: does every member agree again, or was it only a small fix (owner, 23/12/2026)? */
export function AskAgain({ value, onChange }: { value: boolean; onChange: (askAgain: boolean) => void }) {
  const t = usePreferences().messages.policyEdit;
  return (
    <Choices
      label={t.askWhat}
      value={value ? 'all' : 'none'}
      options={[
        { value: 'all', title: t.askAll, sub: t.askAllSub },
        { value: 'none', title: t.askNone, sub: t.askNoneSub },
      ]}
      onChange={(v) => onChange(v === 'all')}
    />
  );
}
