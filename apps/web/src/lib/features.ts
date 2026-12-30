import { type FeatureKey, type FeatureLook, featureOfPage, FEATURES, SITE_FEATURES, type SiteFeatureKey } from '@aangan/validation';

/** What Super Admin switched off for this member and on the website (Master Control, Phase 10.5); the server says it and refuses the rest. */
export type OffList = Partial<Record<FeatureKey | SiteFeatureKey, FeatureLook>>;

/** What stands on this page instead of it; null = it is open. */
export function lookOfPage(off: OffList | undefined, path: string): FeatureLook | null {
  const key = off && (path.startsWith('/app') ? featureOfPage(path) : featureOfPage(path, SITE_FEATURES));
  return (key && off[key]) ?? null;
}

const linksTo = (page: string): string[] => {
  const [before, after] = page.split('*');
  return after === undefined ? [`a[href="${page}"]`, `a[href^="${page}/"]`, `a[href^="${page}?"]`] : [`a[href^="${before}"][href*="${after}"]`];
};
/** "Hidden": every link to such a page is gone, wherever it stands. null = nothing is hidden. */
export function hiddenLinks(off: OffList | undefined): string | null {
  const all: Record<string, { pages: readonly string[] }> = { ...FEATURES, ...SITE_FEATURES };
  const links = Object.entries(off ?? {}).flatMap(([key, look]) => (look === 'HIDDEN' ? (all[key]?.pages ?? []).flatMap(linksTo) : []));
  return links.length > 0 ? `${links.join(',')}{display:none!important}` : null;
}
