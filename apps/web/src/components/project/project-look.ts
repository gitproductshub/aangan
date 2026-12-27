import type { Amenity, LockerPaper, PaymentStep, Pin, ProjectFileKind, ProjectKind, ProjectStage, ProjectType } from '@aangan/validation';
import { fill, type Locale } from '../../i18n/config';
import type { Messages } from '../../i18n/en';
import { FORM_ICON, type KeptFile, nameIn, type Names } from '../../app/app/_property/property-types';
import type { Plot } from './plots';
import type { Progress } from './ProgressPart';

export type ProjectFile = KeptFile<ProjectFileKind>;
/** One project on its short card. Every answer of the API that is shown as a card has these (apps/api/src/projects/project-view.ts). */
export interface ProjectTileLine {
  id: string;
  name: string | null;
  /** What a developer develops (Phase 7.3); null = the project of a builder. */
  type: ProjectType | null;
  kinds: ProjectKind[];
  stage: ProjectStage | null;
  /** "2027-06". */
  readyBy: string | null;
  city: Names | null;
  area: Names | null;
  cover: string | null;
  /** The lowest price of a free unit. */
  from: number | null;
}
/** The units of one kind and size together (apps/api/src/projects/unit-view.ts). */
interface UnitType {
  kind: ProjectKind;
  bhk: number | null;
  total: number;
  free: number;
  area: [number, number] | null;
  price: [number, number] | null;
}
export interface UnitSummary {
  total: number;
  free: number;
  from: number | null;
  types: UnitType[];
}
/** One project on its page. */
export interface LookedProject extends Omit<ProjectTileLine, 'cover'> {
  address: string | null;
  pin: Pin | null;
  /** The RERA number of this project, as its company wrote it. */
  rera: string | null;
  about: string | null;
  amenities: Amenity[];
  files: ProjectFile[];
  units: UnitSummary;
  /** The map of the plots of a developer (Phase 7.4); empty where there are none. */
  plots: Plot[];
  /** How far a developer is (Phase 7.5); null = nothing said. */
  progress: Progress | null;
  /** Which papers its company keeps in the locker (Phase 7.6), never the papers themselves. */
  papers?: LockerPaper[];
  plan: PaymentStep[];
}

export const KIND_ICON: Record<ProjectKind, string> = { PLOT: 'M4 4h16v16H4zM4 12h16M12 4v16', FLAT: FORM_ICON.FLAT, BUNGALOW: FORM_ICON.HOME, SHOP: FORM_ICON.SHOP, OFFICE: 'M4 8h16v11H4zM9 8V6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M4 13h16' };
/** "Flats, shops"; of a developer "Township: plots, shops", and only "Plotting" where there is nothing else. */
export const kindsText = ({ type, kinds }: Pick<ProjectTileLine, 'type' | 'kinds'>, t: Messages['project']): string => {
  const list = kinds.map((k) => t.kinds[k]).join(', ');
  return !type ? list : type === 'PLOTTING' || !list ? t.types[type] : `${t.types[type]}: ${list}`;
};
/** "2 BHK flat", "Shop". */
export const typeText = ({ kind, bhk }: Pick<UnitType, 'kind' | 'bhk'>, t: Messages['project'], property: Messages['property']): string => (bhk ? `${fill(property.bhkOf, { n: bhk })} ${t.one[kind]}` : t.one[kind]);
/** The month as "06/2027", never with a name (owner rule 22/12/2026). */
const monthText = (value: string): string => value.split('-').reverse().join('/');
/** "Ready by 06/2027"; one that is ready says so. */
export const readyText = ({ stage, readyBy }: Pick<ProjectTileLine, 'stage' | 'readyBy'>, t: Messages['project']): string | null => (stage === 'READY' ? t.stages.READY : readyBy ? fill(t.readyBy, { m: monthText(readyBy) }) : null);
/** "Zanzarda Road, Junagadh". */
export const placeText = ({ area, city }: Pick<ProjectTileLine, 'area' | 'city'>, locale: Locale): string => [area, city].flatMap((n) => (n ? [nameIn(n, locale)] : [])).join(', ');
