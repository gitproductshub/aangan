'use client';

import { Button } from './Button';
import { EmptyState } from './EmptyState';
import { usePreferences } from './PreferencesProvider';

export function LoadFailed({ onRetry }: { onRetry: () => void }) {
  const t = usePreferences().messages.admin;
  return (
    <EmptyState
      title={t.loadFail}
      sub={t.loadFailSub}
      action={
        <Button size="md" onClick={onRetry}>
          {t.retry}
        </Button>
      }
    />
  );
}
