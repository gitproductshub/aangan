import { SetMetadata } from '@nestjs/common';
import type { FeatureKey, SiteFeatureKey } from '@aangan/validation';

/** One mark; the one of the route counts before the one of its controller. */
export const FEATURE = 'aangan:feature';
export type FeatureMark = FeatureKey | SiteFeatureKey | 'ALWAYS' | 'PANEL';
/** What this controller / route belongs to in Master Control (P1; Phase 10.5). Every route of the five member panels has a mark (security.e2e.spec.ts). */
export const Feature = (key: FeatureKey | SiteFeatureKey) => SetMetadata<string, FeatureMark>(FEATURE, key);
/** Works also when the whole panel of the role is switched off: support, his notifications, agreements that run. */
export const AlwaysOn = () => SetMetadata<string, FeatureMark>(FEATURE, 'ALWAYS');
/** Belongs to no single feature (Home of a panel): only the switch of the whole panel closes it. */
export const PanelPart = () => SetMetadata<string, FeatureMark>(FEATURE, 'PANEL');
