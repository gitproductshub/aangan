'use client';

import { Button } from '../../../components/Button';
import { EmptyState } from '../../../components/EmptyState';
import { usePreferences } from '../../../components/PreferencesProvider';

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
