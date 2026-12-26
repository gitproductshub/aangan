import { readFile } from 'node:fs/promises';
import type { ProjectFileKind, ProjectKind, ProjectStage } from '@aangan/validation';
import type { DatabaseService, DbActor } from '../database/database.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { FileKeeper } from '../listings/file-keeper.service.js';
import { JUNAGADH, type TestPhoto } from '../listings/test-properties.js';

const SYSTEM: DbActor = { kind: 'system', reason: 'test projects' };
const HOUR = 3_600_000;
interface TestProject {
  builder: string;
  /** How it is found again: never twice the same. */
  name: string;
  as: 'DRAFT' | 'WAITING' | 'LATE' | 'LIVE' | 'REJECTED';
  kinds: ProjectKind[];
  stage: ProjectStage;
  /** Ready in so many months. */
  months?: number;
  area: string | null;
  address: string;
  amenities: string[];
  about: string;
  files: Partial<Record<Exclude<ProjectFileKind, 'VIDEO' | 'BROCHURE'>, TestPhoto[]>>;
  brochure?: true;
}
/** What "Add test properties" gives the test builders (Phase 6.2): every state, one with everything in it, one that waits longer than a day. */
export const TEST_PROJECTS: TestProject[] = [
  { builder: 'Test Builder 1', name: 'Test Shanti Heights', as: 'LIVE', kinds: ['FLAT', 'SHOP'], stage: 'BUILDING', months: 14, area: 'Zanzarda Road', address: 'Near the ring road circle, Zanzarda Road', amenities: ['WATER', 'SECURITY', 'CCTV', 'GARDEN', 'PLAY_AREA', 'GYM'], about: 'Two towers with flats of 2 and 3 BHK, shops on the ground floor and a garden between them.\nThis is a test project, nothing here can be bought.', files: { PHOTO: ['design', 'building', 'living', 'kitchen'], PLAN: ['plan'], DESIGN: ['design'] }, brochure: true },
  { builder: 'Test Builder 1', name: 'Test Shanti Villas', as: 'LIVE', kinds: ['BUNGALOW'], stage: 'READY', area: 'Girnar Road', address: 'Behind the school, Girnar Road', amenities: ['WATER', 'SECURITY', 'GARDEN', 'CLUB'], about: 'Bungalows with a garden of their own and a view of Girnar. This is a test project.', files: { PHOTO: ['bungalow', 'living', 'bedroom'], PLAN: ['plan'] } },
  { builder: 'Test Builder 1', name: 'Test Shanti Plaza', as: 'WAITING', kinds: ['SHOP', 'OFFICE'], stage: 'SOON', months: 30, area: 'M G Road', address: 'M G Road, beside the post office', amenities: ['POWER_BACKUP', 'CCTV'], about: 'Shops and offices on the main road. This is a test project that waits for the check.', files: { PHOTO: ['office', 'shop'] } },
  { builder: 'Test Builder 1', name: 'Test Shanti Park', as: 'REJECTED', kinds: ['FLAT'], stage: 'SOON', months: 24, area: 'Joshipura', address: 'Joshipura main road', amenities: [], about: 'A test project that was sent back.', files: {} },
  { builder: 'Test Builder 1', name: 'Test Shanti Green', as: 'DRAFT', kinds: ['FLAT', 'BUNGALOW'], stage: 'SOON', months: 36, area: null, address: '', amenities: [], about: '', files: {} },
  { builder: 'Test Builder 2', name: 'Test Girnar Square', as: 'LIVE', kinds: ['SHOP', 'OFFICE'], stage: 'BUILDING', months: 8, area: 'Moti Baug', address: 'Moti Baug, opposite the garden', amenities: ['POWER_BACKUP', 'SECURITY', 'CCTV'], about: 'Offices and shops for small companies. This is a test project of the second company.', files: { PHOTO: ['building', 'office'], DESIGN: ['design'] } },
  { builder: 'Test Builder 2', name: 'Test Girnar Arcade', as: 'LATE', kinds: ['SHOP'], stage: 'BUILDING', months: 5, area: 'Talav Darwaja', address: 'Talav Darwaja', amenities: [], about: 'A row of shops. This test project waits longer than a day.', files: { PHOTO: ['shop'] } },
];

const inMonths = (n: number) => new Date(Date.now() + n * 30.4 * 24 * HOUR).toISOString().slice(0, 7);
const ago = (ms: number) => new Date(Date.now() - ms);

/** Puts in what is not there: written as the builder himself, then decided as if Super Admin had. What was tried out with the others stays as it is. */
export async function fillTestProjects(database: DatabaseService, keeper: FileKeeper, people: { id: string; name: string }[], pictures: (names: TestPhoto[]) => Promise<Map<TestPhoto, { big: Buffer; small: Buffer }>>): Promise<number> {
  const there = await database.run(SYSTEM, (db) => db.project.findMany({ where: { isTest: true, deletedAt: null }, select: { name: true } }));
  const missing = TEST_PROJECTS.filter((p) => !there.some((x) => x.name === p.name));
  if (missing.length === 0) return 0;
  let added = 0;
  const drawn = keeper.on ? await pictures([...new Set(missing.flatMap((p) => Object.values(p.files).flat()))]) : new Map<TestPhoto, never>();
  const paper = keeper.on ? await readFile(new URL('../../data/test-photos/brochure.pdf', import.meta.url)) : null;
  for (const { builder, area, months, as, files, brochure, name, kinds, stage, amenities, about, address } of missing) {
    const userId = people.find((p) => p.name === builder)?.id;
    if (!userId) continue;
    const kept: Omit<Prisma.ProjectFileCreateManyInput, 'projectId'>[] = [];
    for (const [kind, names] of Object.entries(files)) {
      const photos = keeper.on ? await Promise.all(names.map((n) => keeper.keep(drawn.get(n)!))) : [];
      kept.push(...photos.map((photo, i) => ({ ...photo, kind, position: i + 1 })));
    }
    if (brochure && paper) kept.push({ ...(await keeper.keepPdf(paper)), kind: 'BROCHURE', position: 1, name: 'Test brochure.pdf' });
    const id = await database.run({ kind: 'member', userId, role: 'BUILDER' }, async (db) => {
      const company = await db.company.findUnique({ where: { ownerId: userId }, select: { id: true } });
      if (!company) return null;
      const known = area ? await db.listEntry.findFirst({ where: { kind: 'AREA', parentId: JUNAGADH, nameEn: { equals: area, mode: 'insensitive' } }, select: { id: true } }) : null;
      const sentAt = as === 'DRAFT' ? null : ago(as === 'WAITING' ? 3 * HOUR : as === 'LATE' ? 28 * HOUR : 72 * HOUR);
      const place = area ? (known ? { areaId: known.id } : { areaText: area }) : {};
      const made = await db.project.create({ data: { companyId: company.id, name, kinds, stage, amenities, about: about || null, address: address || null, ...place, cityId: JUNAGADH, readyBy: months ? inMonths(months) : null, step: as === 'DRAFT' ? 'place' : 'check', sentAt }, select: { id: true } });
      await db.projectFile.createMany({ data: kept.map((f) => ({ ...f, projectId: made.id })) });
      if (as !== 'DRAFT') await db.project.update({ where: { id: made.id }, data: { status: 'WAITING' } });
      return made.id;
    });
    if (id) added += 1;
    if (id && as === 'LIVE') await database.run(SYSTEM, (db) => db.project.update({ where: { id }, data: { status: 'LIVE', approvedAt: ago(48 * HOUR) } }));
    if (id && as === 'REJECTED') await database.run(SYSTEM, (db) => db.project.update({ where: { id }, data: { status: 'REJECTED', rejectReason: 'Please add photos of the place.' } }));
  }
  return added;
}
