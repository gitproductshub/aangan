import type { Amenity, ProjectFileKind, ProjectKind, ProjectStage } from '@aangan/validation';
import { fill, type Locale } from '../../i18n/config';
import type { Messages } from '../../i18n/en';
import { FORM_ICON, type KeptFile, nameIn, type Names } from '../../app/app/_property/property-types';

export type ProjectFile = KeptFile<ProjectFileKind>;
/** One project on its short card. Every answer of the API that is shown as a card has these (apps/api/src/projects/project-view.ts). */
export interface ProjectTileLine {
  id: string;
  name: string | null;
  kinds: ProjectKind[];
  stage: ProjectStage | null;
  /** "2027-06". */
  readyBy: string | null;
  city: Names | null;
  area: Names | null;
  cover: string | null;
}
/** One project on its page. */
export interface LookedProject extends Omit<ProjectTileLine, 'cover'> {
  address: string | null;
  about: string | null;
  amenities: Amenity[];
  files: ProjectFile[];
}

export const KIND_ICON: Record<ProjectKind, string> = { FLAT: FORM_ICON.FLAT, BUNGALOW: FORM_ICON.HOME, SHOP: FORM_ICON.SHOP, OFFICE: 'M4 8h16v11H4zM9 8V6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M4 13h16' };
/** "Flats, shops". */
export const kindsText = (kinds: readonly ProjectKind[], t: Messages['project']): string => kinds.map((k) => t.kinds[k]).join(', ');
/** The month as "06/2027", never with a name (owner rule 22/12/2026). */
const monthText = (value: string): string => value.split('-').reverse().join('/');
/** "Ready by 06/2027"; one that is ready says so. */
export const readyText = ({ stage, readyBy }: Pick<ProjectTileLine, 'stage' | 'readyBy'>, t: Messages['project']): string | null => (stage === 'READY' ? t.stages.READY : readyBy ? fill(t.readyBy, { m: monthText(readyBy) }) : null);
/** "Zanzarda Road, Junagadh". */
export const placeText = ({ area, city }: Pick<ProjectTileLine, 'area' | 'city'>, locale: Locale): string => [area, city].flatMap((n) => (n ? [nameIn(n, locale)] : [])).join(', ');
