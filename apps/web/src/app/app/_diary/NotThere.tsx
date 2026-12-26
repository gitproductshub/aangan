import Link from 'next/link';
import { EmptyState } from '../../../components/EmptyState';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import find from '../_find/Find.module.css';

/** Instead of a contact or a property that is still on its way, or gone. */
export function NotThere({ failed, back, onRetry }: { failed: 'gone' | 'load' | null; back: '/app/diary/contacts' | '/app/diary/property'; onRetry: () => void }) {
  const { messages } = usePreferences();
  if (failed === 'gone')
    return (
      <EmptyState
        title={messages.diary.gone}
        action={
          <Link href={back} className={find.goFind}>
            {messages.diary.title}
          </Link>
        }
      />
    );
  return failed ? <LoadFailed onRetry={onRetry} /> : <SkeletonList rows={4} label={messages.common.loading} />;
}
