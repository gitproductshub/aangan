import { readFile } from 'node:fs/promises';
import type { ProjectFileKind, ProjectKind, ProjectStage, ProjectType } from '@aangan/validation';
import type { DatabaseService, DbActor } from '../database/database.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { FileKeeper } from '../listings/file-keeper.service.js';
import { JUNAGADH, type TestPhoto } from '../listings/test-properties.js';

const SYSTEM: DbActor = { kind: 'system', reason: 'test projects' };
const HOUR = 3_600_000;
interface TestProject {
  /** Whose company: a test builder or a test developer. */
  owner: string;
  /** How it is found again: never twice the same. */
  name: string;
  as: 'DRAFT' | 'WAITING' | 'LATE' | 'LIVE' | 'REJECTED';
  /** Of a developer (Phase 7.3). */
  type?: ProjectType;
  kinds: ProjectKind[];
  stage: ProjectStage;
  /** Ready in so many months. */
  months?: number;
  area: string | null;
  address: string;
  pin?: [lat: number, lng: number];
  rera?: string;
  amenities: string[];
  about: string;
  files: Partial<Record<Exclude<ProjectFileKind, 'VIDEO' | 'BROCHURE'>, TestPhoto[]>>;
  brochure?: true;
  units?: TestUnits[];
  plan?: [what: string, percent: number][];
}
/** A-101 to A-504: so many floors, so many on each. The first ones are sold, the next ones booked. */
interface TestUnits {
  kind: ProjectKind;
  block: string;
  floors: number;
  each: number;
  bhk?: number;
  area: number;
  price: number;
  sold: number;
  booked: number;
}
/** What "Add test properties" gives the test builders (Phase 6.2) and developers (Phase 7.3): every state, one with everything in it, one that waits longer than a day. */
export const TEST_PROJECTS: TestProject[] = [
  { owner: 'Test Builder 1', name: 'Test Shanti Heights', as: 'LIVE', kinds: ['FLAT', 'SHOP'], stage: 'BUILDING', months: 14, area: 'Zanzarda Road', address: 'Near the ring road circle, Zanzarda Road', pin: [21.5349, 70.4425], rera: 'PR/GJ/JUNAGADH/TEST/RAA00001', amenities: ['WATER', 'SECURITY', 'CCTV', 'GARDEN', 'PLAY_AREA', 'GYM'], about: 'Two towers with flats of 2 and 3 BHK, shops on the ground floor and a garden between them.\nThis is a test project, nothing here can be bought.', files: { PHOTO: ['design', 'building', 'living', 'kitchen'], PLAN: ['plan'], DESIGN: ['design'] }, brochure: true, units: [{ kind: 'FLAT', block: 'A', floors: 8, each: 4, bhk: 2, area: 950, price: 3_850_000, sold: 9, booked: 5 }, { kind: 'FLAT', block: 'B', floors: 6, each: 2, bhk: 3, area: 1420, price: 5_900_000, sold: 3, booked: 2 }, { kind: 'SHOP', block: 'S', floors: 1, each: 6, area: 320, price: 2_800_000, sold: 2, booked: 1 }], plan: [['Booking', 10], ['Foundation ready', 20], ['Each slab', 40], ['Plaster and tiles', 20], ['Keys', 10]] },
  { owner: 'Test Builder 1', name: 'Test Shanti Villas', as: 'LIVE', kinds: ['BUNGALOW'], stage: 'READY', area: 'Girnar Road', address: 'Behind the school, Girnar Road', amenities: ['WATER', 'SECURITY', 'GARDEN', 'CLUB'], about: 'Bungalows with a garden of their own and a view of Girnar. This is a test project.', files: { PHOTO: ['bungalow', 'living', 'bedroom'], PLAN: ['plan'] }, units: [{ kind: 'BUNGALOW', block: 'V', floors: 1, each: 8, bhk: 4, area: 2400, price: 12_500_000, sold: 6, booked: 2 }] },
  { owner: 'Test Builder 1', name: 'Test Shanti Plaza', as: 'WAITING', kinds: ['SHOP', 'OFFICE'], stage: 'SOON', months: 30, area: 'M G Road', address: 'M G Road, beside the post office', amenities: ['POWER_BACKUP', 'CCTV'], about: 'Shops and offices on the main road. This is a test project that waits for the check.', files: { PHOTO: ['office', 'shop'] } },
  { owner: 'Test Builder 1', name: 'Test Shanti Park', as: 'REJECTED', kinds: ['FLAT'], stage: 'SOON', months: 24, area: 'Joshipura', address: 'Joshipura main road', amenities: [], about: 'A test project that was sent back.', files: {} },
  { owner: 'Test Builder 1', name: 'Test Shanti Green', as: 'DRAFT', kinds: ['FLAT', 'BUNGALOW'], stage: 'SOON', months: 36, area: null, address: '', amenities: [], about: '', files: {} },
  { owner: 'Test Builder 2', name: 'Test Girnar Square', as: 'LIVE', kinds: ['SHOP', 'OFFICE'], stage: 'BUILDING', months: 8, area: 'Moti Baug', address: 'Moti Baug, opposite the garden', amenities: ['POWER_BACKUP', 'SECURITY', 'CCTV'], about: 'Offices and shops for small companies. This is a test project of the second company.', files: { PHOTO: ['building', 'office'], DESIGN: ['design'] }, units: [{ kind: 'SHOP', block: 'G', floors: 1, each: 10, area: 280, price: 2_100_000, sold: 1, booked: 0 }, { kind: 'OFFICE', block: 'F', floors: 3, each: 6, area: 540, price: 3_400_000, sold: 0, booked: 3 }], plan: [['Booking', 25], ['Structure ready', 50], ['Keys', 25]] },
  { owner: 'Test Builder 2', name: 'Test Girnar Arcade', as: 'LATE', kinds: ['SHOP'], stage: 'BUILDING', months: 5, area: 'Talav Darwaja', address: 'Talav Darwaja', amenities: [], about: 'A row of shops. This test project waits longer than a day.', files: { PHOTO: ['shop'] } },
  { owner: 'Test Developer 1', name: 'Test Gir Greens Township', as: 'LIVE', type: 'TOWNSHIP', kinds: ['PLOT', 'BUNGALOW', 'SHOP'], stage: 'BUILDING', months: 20, area: 'Khamdhrol Road', address: 'Khamdhrol Road, beside the water tank', pin: [21.5474, 70.4561], rera: 'PR/GJ/JUNAGADH/TEST/RAA00071', amenities: ['WATER', 'SECURITY', 'GARDEN', 'PLAY_AREA', 'CLUB'], about: 'Plots, bungalows and a row of shops around a garden, all roads 9 metres wide or more.\nThis is a test project, nothing here can be bought.', files: { PHOTO: ['plot', 'bungalow', 'design'], MASTER: ['plan'], DESIGN: ['design'] }, brochure: true, units: [{ kind: 'PLOT', block: 'A', floors: 1, each: 24, area: 1800, price: 2_700_000, sold: 7, booked: 4 }, { kind: 'PLOT', block: 'B', floors: 1, each: 18, area: 2700, price: 3_900_000, sold: 4, booked: 2 }, { kind: 'PLOT', block: 'C', floors: 1, each: 10, area: 4500, price: 6_250_000, sold: 1, booked: 1 }, { kind: 'BUNGALOW', block: 'V', floors: 1, each: 12, bhk: 3, area: 1900, price: 8_500_000, sold: 3, booked: 2 }, { kind: 'SHOP', block: 'S', floors: 1, each: 8, area: 300, price: 2_200_000, sold: 1, booked: 0 }], plan: [['Booking', 20], ['Sale deed', 80]] },
  { owner: 'Test Developer 1', name: 'Test Kesar Plots', as: 'LIVE', type: 'PLOTTING', kinds: ['PLOT'], stage: 'READY', area: 'Vadal Road', address: 'Vadal Road, after the railway crossing', pin: [21.5688, 70.4871], amenities: ['WATER', 'SECURITY'], about: 'Plots with road, water line and street lights. This is a test project.', files: { PHOTO: ['plot'], MASTER: ['plan'] }, units: [{ kind: 'PLOT', block: '', floors: 1, each: 64, area: 1350, price: 1_650_000, sold: 38, booked: 9 }] },
  { owner: 'Test Developer 1', name: 'Test Gir Business Park', as: 'WAITING', type: 'COMMERCIAL', kinds: ['SHOP', 'OFFICE'], stage: 'SOON', months: 32, area: 'Moti Baug', address: 'Moti Baug main road', amenities: ['POWER_BACKUP', 'CCTV'], about: 'Shops below, offices above. This is a test project that waits for the check.', files: { PHOTO: ['office', 'shop'], MASTER: ['plan'] } },
  { owner: 'Test Developer 1', name: 'Test Amba Homes', as: 'REJECTED', type: 'RESIDENTIAL', kinds: ['FLAT', 'BUNGALOW'], stage: 'SOON', months: 26, area: 'Joshipura', address: 'Joshipura', amenities: [], about: 'A test project that was sent back.', files: {} },
  { owner: 'Test Developer 1', name: 'Test Lake View Plots', as: 'DRAFT', type: 'PLOTTING', kinds: ['PLOT'], stage: 'SOON', months: 30, area: null, address: '', amenities: [], about: '', files: {} },
  { owner: 'Test Developer 2', name: 'Test Girnar Meadows', as: 'LIVE', type: 'RESIDENTIAL', kinds: ['BUNGALOW'], stage: 'BUILDING', months: 11, area: 'Girnar Road', address: 'Girnar Road, opposite the school', amenities: ['WATER', 'GARDEN'], about: 'Bungalows in one row. This is a test project of the second developer.', files: { PHOTO: ['bungalow', 'living'], PLAN: ['plan'] }, units: [{ kind: 'BUNGALOW', block: 'M', floors: 1, each: 9, bhk: 3, area: 1750, price: 7_400_000, sold: 2, booked: 1 }] },
];

const inMonths = (n: number) => new Date(Date.now() + n * 30.4 * 24 * HOUR).toISOString().slice(0, 7);
const ago = (ms: number) => new Date(Date.now() - ms);

/** Puts in what is not there: written as the member himself, then decided as if Super Admin had. What was tried out with the others stays as it is. */
export async function fillTestProjects(database: DatabaseService, keeper: FileKeeper, people: { id: string; name: string }[], pictures: (names: TestPhoto[]) => Promise<Map<TestPhoto, { big: Buffer; small: Buffer }>>): Promise<number> {
  const there = await database.run(SYSTEM, (db) => db.project.findMany({ where: { isTest: true, deletedAt: null }, select: { name: true } }));
  const missing = TEST_PROJECTS.filter((p) => !there.some((x) => x.name === p.name));
  if (missing.length === 0) return fillUnits(database);
  let added = 0;
  const drawn = keeper.on ? await pictures([...new Set(missing.flatMap((p) => Object.values(p.files).flat()))]) : new Map<TestPhoto, never>();
  const paper = keeper.on ? await readFile(new URL('../../data/test-photos/brochure.pdf', import.meta.url)) : null;
  for (const { owner, type, pin, rera, area, months, as, files, brochure, name, kinds, stage, amenities, about, address } of missing) {
    const userId = people.find((p) => p.name === owner)?.id;
    if (!userId) continue;
    const kept: Omit<Prisma.ProjectFileCreateManyInput, 'projectId'>[] = [];
    for (const [kind, names] of Object.entries(files)) {
      const photos = keeper.on ? await Promise.all(names.map((n) => keeper.keep(drawn.get(n)!))) : [];
      kept.push(...photos.map((photo, i) => ({ ...photo, kind, position: i + 1 })));
    }
    if (brochure && paper) kept.push({ ...(await keeper.keepPdf(paper)), kind: 'BROCHURE', position: 1, name: 'Test brochure.pdf' });
    const id = await database.run({ kind: 'member', userId, role: type ? 'DEVELOPER' : 'BUILDER' }, async (db) => {
      const company = await db.company.findUnique({ where: { ownerId: userId }, select: { id: true } });
      if (!company) return null;
      const known = area ? await db.listEntry.findFirst({ where: { kind: 'AREA', parentId: JUNAGADH, nameEn: { equals: area, mode: 'insensitive' } }, select: { id: true } }) : null;
      const sentAt = as === 'DRAFT' ? null : ago(as === 'WAITING' ? 3 * HOUR : as === 'LATE' ? 28 * HOUR : 72 * HOUR);
      const place = area ? (known ? { areaId: known.id } : { areaText: area }) : {};
      const made = await db.project.create({ data: { companyId: company.id, name, type: type ?? null, lat: pin?.[0], lng: pin?.[1], rera: rera ?? null, kinds, stage, amenities, about: about || null, address: address || null, ...place, cityId: JUNAGADH, readyBy: months ? inMonths(months) : null, step: as === 'DRAFT' ? 'place' : 'check', sentAt }, select: { id: true } });
      await db.projectFile.createMany({ data: kept.map((f) => ({ ...f, projectId: made.id })) });
      if (as !== 'DRAFT') await db.project.update({ where: { id: made.id }, data: { status: 'WAITING' } });
      return made.id;
    });
    if (id) added += 1;
    if (id && as === 'LIVE') await database.run(SYSTEM, (db) => db.project.update({ where: { id }, data: { status: 'LIVE', approvedAt: ago(48 * HOUR) } }));
    if (id && as === 'REJECTED') await database.run(SYSTEM, (db) => db.project.update({ where: { id }, data: { status: 'REJECTED', rejectReason: 'Please add photos of the place.' } }));
  }
  await fillUnits(database);
  return added;
}

/** Units and payment plan for the test projects that have none yet (Phase 6.3), also for those that were put in before there were units. */
async function fillUnits(database: DatabaseService): Promise<number> {
  return database.run(SYSTEM, async (db) => {
    const rows = await db.project.findMany({ where: { isTest: true, deletedAt: null, units: { none: {} }, name: { in: TEST_PROJECTS.flatMap((p) => (p.units ? [p.name] : [])) } }, select: { id: true, name: true } });
    for (const { id, name } of rows) {
      const { units = [], plan = [] } = TEST_PROJECTS.find((p) => p.name === name) ?? {};
      await db.projectUnit.createMany({ data: units.flatMap((u) => testUnits(id, u)) });
      await db.project.update({ where: { id }, data: { paymentPlan: plan.map(([what, percent]) => ({ what, percent })) } });
    }
    return rows.length;
  });
}
function testUnits(projectId: string, { kind, block, floors, each, bhk, area, price, sold, booked }: TestUnits): Prisma.ProjectUnitCreateManyInput[] {
  return Array.from({ length: floors * each }, (_, i) => {
    const floor = Math.floor(i / each);
    // Plots are taken here and there, not one after the other; 7 steps on meets each one once (no block has a multiple of 7).
    const turn = kind === 'PLOT' ? (i * 7) % each : i;
    const status = turn < sold ? 'SOLD' : turn < sold + booked ? 'BOOKED' : 'AVAILABLE';
    // A higher floor costs a little more.
    return { projectId, kind, name: `${block ? `${block}-` : ''}${floors > 1 ? floor + 1 : ''}${String((i % each) + 1).padStart(2, '0')}`, bhk: bhk ?? null, area, price: price + floor * 25_000, status, ...(status === 'AVAILABLE' ? {} : { bookedAt: ago(20 * HOUR + (status === 'SOLD' ? (i % 5) * 30 * 24 * HOUR : 0)) }), ...(status === 'SOLD' ? { soldAt: ago(5 * HOUR + (i % 5) * 30 * 24 * HOUR) } : {}) };
  });
}
