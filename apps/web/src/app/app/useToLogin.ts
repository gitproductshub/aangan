import { useRouter } from 'next/navigation';
import { useCallback } from 'react';
import { dropLayers } from '../../lib/back-guard';

/** The only way from the panel to the login screen: first takes away what held Back here, so Back works normally there. */
export function useToLogin(): () => Promise<void> {
  const router = useRouter();
  return useCallback(() => dropLayers('panel').then(() => router.replace('/login')), [router]);
}
