import { type PaymentStep, type ProjectKind, type UnitFields, UNITS, type UnitState } from '@aangan/validation';
import type { Db } from '../database/database.service.js';
import type { ProjectUnit } from '../generated/prisma/client.js';

/** All units of one kind and size together: "2 BHK flats, 850 to 920 sq ft, from 35 lakh, 12 of 40 free". */
interface UnitType {
  kind: ProjectKind;
  bhk: number | null;
  total: number;
  free: number;
  /** Smallest and biggest, of all of them. */
  area: [number, number] | null;
  /** Lowest and highest, of the free ones; null = no price said, or none is free. */
  price: [number, number] | null;
}
/** What everybody may know about the units of a project. Never which one is free: that is asked. */
export interface UnitSummary {
  total: number;
  free: number;
  /** The lowest price of a free one. */
  from: number | null;
  types: UnitType[];
}
/** One plot on the map of a developer's project (P3 "Plot-wise availability map"; Phase 7.4): number, size, status. Its price and who has it are never here. */
export type PlotLine = Pick<UnitLine, 'name' | 'area' | 'status'>;
/** For the company itself. */
export interface UnitCounts {
  total: number;
  counts: Record<UnitState, number>;
}
export interface UnitLine extends UnitFields {
  id: string;
  status: UnitState;
  bookedAt: string | null;
  soldAt: string | null;
  /** Whom it is booked or sold for, when the company said it (Phase 6.5). */
  customer: { id: string; name: string | null } | null;
}

export const NO_UNITS: UnitSummary = { total: 0, free: 0, from: null, types: [] };
const least = (a: number | null, b: number | null) => (a === null ? b : b === null ? a : Math.min(a, b));
const most = (a: number | null, b: number | null) => (a === null ? b : b === null ? a : Math.max(a, b));
const span = (from: number | null, to: number | null): [number, number] | null => (from === null || to === null ? null : [from, to]);

/** The units of these projects in one question to the database, however many projects there are. */
export async function unitsOf(db: Db, projectIds: string[]): Promise<Map<string, UnitSummary>> {
  const groups = projectIds.length
    ? await db.projectUnit.groupBy({ by: ['projectId', 'kind', 'bhk', 'status'], where: { projectId: { in: projectIds }, deletedAt: null }, _count: true, _min: { area: true, price: true }, _max: { area: true, price: true }, orderBy: [{ kind: 'asc' }, { bhk: 'asc' }] })
    : [];
  return new Map(
    projectIds.map((id) => {
      const own = groups.filter((g) => g.projectId === id);
      const types = [...new Set(own.map((g) => `${g.kind} ${g.bhk}`))].map((key) => {
        const same = own.filter((g) => `${g.kind} ${g.bhk}` === key);
        const free = same.find((g) => g.status === 'AVAILABLE');
        const first = same[0]!;
        return {
          kind: first.kind as ProjectKind,
          bhk: first.bhk,
          total: same.reduce((n, g) => n + g._count, 0),
          free: free?._count ?? 0,
          area: span(same.map((g) => g._min.area).reduce(least), same.map((g) => g._max.area).reduce(most)),
          price: free?._min.price && free._max.price ? ([Number(free._min.price), Number(free._max.price)] as [number, number]) : null,
        };
      });
      return [id, { total: types.reduce((n, t) => n + t.total, 0), free: types.reduce((n, t) => n + t.free, 0), from: types.map((t) => t.price?.[0] ?? null).reduce(least, null), types }];
    }),
  );
}

/** The plots of one project, for everybody who sees the project: at most UNITS.project of them, so the map is whole at once. */
export async function plotsOf(db: Db, projectId: string): Promise<PlotLine[]> {
  const rows = await db.projectUnit.findMany({ where: { projectId, kind: 'PLOT', deletedAt: null }, select: { name: true, area: true, status: true }, orderBy: { id: 'asc' }, take: UNITS.project });
  return rows.map((row) => ({ ...row, status: row.status as UnitState }));
}

/** `names`: the customers this member has (leadNames); Sales reads no other one. */
export function unitLine(row: ProjectUnit, names: Map<string, string | null>): UnitLine {
  return { id: row.id, kind: row.kind as ProjectKind, name: row.name, bhk: row.bhk, area: row.area, price: row.price === null ? null : Number(row.price), status: row.status as UnitState, bookedAt: row.bookedAt?.toISOString() ?? null, soldAt: row.soldAt?.toISOString() ?? null, customer: row.leadId && names.has(row.leadId) ? { id: row.leadId, name: names.get(row.leadId) ?? null } : null };
}

export const planOf = (value: unknown): PaymentStep[] => (Array.isArray(value) ? (value as PaymentStep[]) : []);
