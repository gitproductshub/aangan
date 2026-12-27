import { type Amenity, type PaymentStep, PROJECT_FILES, type ProjectFields, type ProjectFileKind, type ProjectKind, projectMissing, type ProjectStage, type ProjectStep, type ProjectType } from '@aangan/validation';
import { fileLink } from '../files/file-links.js';
import type { Prisma } from '../generated/prisma/client.js';
import { STILL_THERE } from '../listings/listing-files.js';
import { type PlotLine, type UnitSummary, NO_UNITS, planOf } from './unit-view.js';
import { type Names, names } from '../listings/listing-view.js';

export const PROJECT_STATES = ['DRAFT', 'WAITING', 'LIVE', 'REJECTED'] as const;
export type ProjectState = (typeof PROJECT_STATES)[number];

/** A photo, floor plan, 3D picture, the video or a brochure; the links work for an hour or two. */
export interface ProjectFileView {
  id: string;
  kind: ProjectFileKind;
  url: string;
  /** Only a picture has a small one. */
  small: string | null;
  name: string | null;
  bytes: number;
  width: number | null;
  height: number | null;
  seconds: number | null;
}
/** One project on its short card. */
export interface ProjectLine {
  id: string;
  name: string | null;
  status: ProjectState;
  /** Everything needed is answered: a draft can be sent. */
  complete: boolean;
  /** Of a developer (Phase 7.3); null = the project of a builder. */
  type: ProjectType | null;
  kinds: ProjectKind[];
  stage: ProjectStage | null;
  readyBy: string | null;
  city: Names | null;
  area: Names | null;
  cover: string | null;
  /** The lowest price of a free unit. */
  from: number | null;
  sentAt: string | null;
  approvedAt: string | null;
  updatedAt: string;
}
export interface ProjectFull extends ProjectLine, Omit<ProjectFields, 'name' | 'type' | 'kinds' | 'stage' | 'readyBy'> {
  step: ProjectStep;
  rejectReason: string | null;
  files: ProjectFileView[];
  units: UnitSummary;
  /** The map of its plots; empty where there are none. */
  plots: PlotLine[];
  plan: PaymentStep[];
}

/** One project on its page: what everybody may see of it, and its brochures only where somebody is logged in. */
export type LookedProject = Pick<ProjectFull, 'id' | 'name' | 'type' | 'kinds' | 'stage' | 'readyBy' | 'city' | 'area' | 'from' | 'address' | 'pin' | 'rera' | 'about' | 'amenities' | 'files' | 'units' | 'plots' | 'plan'>;
export const lookedProject = ({ id, name, type, kinds, stage, readyBy, city, area, from, address, pin, rera, about, amenities, files, units, plots, plan }: ProjectFull): LookedProject => ({ id, name, type, kinds, stage, readyBy, city, area, from, address, pin, rera, about, amenities, files, units, plots, plan });

const NAMES = { select: { nameEn: true, nameHi: true, nameGu: true } } as const;
/** With the first photo, or with everything that was added. */
export const PROJECT_LINE = { city: NAMES, area: NAMES, files: { where: { ...STILL_THERE, kind: 'PHOTO' }, orderBy: { position: 'asc' }, take: 1 } } as const satisfies Prisma.ProjectInclude;
export const PROJECT_FULL = { city: NAMES, area: NAMES, files: { where: STILL_THERE, orderBy: { position: 'asc' } } } as const satisfies Prisma.ProjectInclude;
export type ProjectRow = Prisma.ProjectGetPayload<{ include: typeof PROJECT_FULL }>;

const isPicture = (kind: string) => PROJECT_FILES[kind as ProjectFileKind].as === 'PHOTO';
export function projectFile(secret: string, f: Omit<ProjectFileView, 'kind' | 'url' | 'small'> & { kind: string }): ProjectFileView {
  const picture = isPicture(f.kind);
  return { id: f.id, kind: f.kind as ProjectFileKind, url: fileLink(secret, f.id, picture ? 'big' : 'file'), small: picture ? fileLink(secret, f.id, 'small') : null, name: f.name, bytes: f.bytes, width: f.width, height: f.height, seconds: f.seconds };
}

const answers = (row: ProjectRow): ProjectFields => ({
  name: row.name,
  type: row.type as ProjectType | null,
  kinds: row.kinds as ProjectKind[],
  stage: row.stage as ProjectStage | null,
  readyBy: row.readyBy,
  cityId: row.cityId,
  areaId: row.areaId,
  areaText: row.areaText,
  address: row.address,
  pin: row.lat && row.lng ? { lat: Number(row.lat), lng: Number(row.lng) } : null,
  rera: row.rera,
  amenities: row.amenities as Amenity[],
  about: row.about,
});
export const isWhole = (row: ProjectRow): boolean => projectMissing(answers(row)).length === 0;

export function projectLine(secret: string, row: ProjectRow, units: UnitSummary = NO_UNITS): ProjectLine {
  const cover = row.files.find((f) => f.kind === 'PHOTO');
  return {
    id: row.id,
    name: row.name,
    status: row.status as ProjectState,
    complete: isWhole(row),
    type: row.type as ProjectType | null,
    kinds: row.kinds as ProjectKind[],
    stage: row.stage as ProjectStage | null,
    readyBy: row.readyBy,
    city: row.city && names(row.city),
    area: row.area ? names(row.area) : row.areaText ? { en: row.areaText, hi: null, gu: null } : null,
    cover: cover ? fileLink(secret, cover.id, 'small') : null,
    from: units.from,
    sentAt: row.sentAt?.toISOString() ?? null,
    approvedAt: row.approvedAt?.toISOString() ?? null,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function projectFull(secret: string, row: ProjectRow, units: UnitSummary = NO_UNITS, plots: PlotLine[] = []): ProjectFull {
  return { ...projectLine(secret, row, units), ...answers(row), step: row.step as ProjectStep, rejectReason: row.rejectReason, files: row.files.map((f) => projectFile(secret, f)), units, plots, plan: planOf(row.paymentPlan) };
}
