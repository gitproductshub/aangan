/** What this copy of the website is (written into the code at build time, V5-19) and how it compares with the live one. */
export interface AppVersion {
  version: string;
  build: number;
}

export interface VersionPolicy {
  /** The oldest build allowed to keep running. */
  minBuild: number;
  /** Versions switched off at once (a bad release). */
  blocked: string[];
}

export const OWN_VERSION: AppVersion = {
  version: process.env.NEXT_PUBLIC_APP_VERSION ?? 'dev',
  build: Number(process.env.NEXT_PUBLIC_APP_BUILD ?? 0) || 0,
};

/**
 * ok = nothing to do; update = a newer version is live (apply quietly when the person is not typing);
 * force = this version is too old or switched off (refresh now, V5-19 minimum version check).
 */
export function compareVersion(own: AppVersion, live: AppVersion | null, policy: VersionPolicy | null): 'ok' | 'update' | 'force' {
  if (own.version === 'dev') return 'ok';
  // It is the live one: a refresh would bring the same again, without end.
  if (live?.version === own.version) return 'ok';
  if (policy && (own.build < policy.minBuild || policy.blocked.includes(own.version))) return 'force';
  if (live && live.build >= own.build) return 'update';
  return 'ok';
}
