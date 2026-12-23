'use client';

import { LoadFailed } from '../../components/LoadFailed';
import { useMessages } from '../../components/PreferencesProvider';
import { SkeletonList } from '../../components/Skeleton';
import { type PolicyInLanguage, policyVersionText, usePolicy } from '../../lib/policy';
import { PolicyArticle } from './PolicyArticle';

/** The live text on /terms and /privacy: sent with the page, or loaded here when the server could not get it in time. */
export function PolicyText({ kind, initial }: { kind: 'terms' | 'privacy'; initial: PolicyInLanguage | null }) {
  const m = useMessages();
  const { policy, failed, load } = usePolicy(true, initial);
  if (failed) return <LoadFailed onRetry={() => void load()} />;
  if (!policy) return <SkeletonList rows={5} label={m.common.loading} />;
  return <PolicyArticle title={kind === 'terms' ? m.login.termsTitle : m.login.privTitle} version={policyVersionText(m, policy)} sections={policy[kind]} />;
}
