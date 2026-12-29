import type { RateUnit } from '@aangan/validation';
import { shopIdentity } from '../account/rera.service.js';
import type { DatabaseService } from '../database/database.service.js';
import type { FileKeeper } from '../listings/file-keeper.service.js';
import { JUNAGADH, type TestPhoto } from '../listings/test-properties.js';

const does = (...n: number[]) => n.map((x) => `01992000-0000-7000-8000-000000000${x}`);
interface TestShop {
  owner: string;
  name: string;
  address: string;
  opensAt: number;
  closesAt: number;
  closedDays: number[];
  /** On the map (Phase 8.3). */
  pin?: [lat: number, lng: number];
  /** "Verified": has it, waits for it, or was refused (Phase 8.4). */
  badge: 'VERIFIED' | 'WAITING' | 'REFUSED';
  /** From Super Admin's list. */
  does: string[];
  /** Which of the areas of Junagadh; none = the whole city. */
  areas: [from: number, to: number];
  offers: { name: string; about?: string; rate?: number; unit?: RateUnit; photo?: TestPhoto }[];
  /** Photos of old work. */
  work: TestPhoto[];
}

/** Shops of "Test Vendor 1" to 3 (Phase 8.1) with rates and old work (Phase 8.2); the fourth one, in the demo, has written nothing yet. */
const TEST_SHOPS: TestShop[] = [
  {
    owner: 'Test Vendor 1', name: 'Test Interior Studio', address: 'First floor, near the bus stand, Junagadh', opensAt: 600, closesAt: 1200, closedDays: [0], pin: [21.5205, 70.4622], badge: 'VERIFIED', does: does(203, 209), areas: [0, 4],
    offers: [
      { name: 'Modular kitchen', about: 'Cupboards, stone top and fitting. Three colours to choose from.', rate: 1250, unit: 'SQFT', photo: 'kitchen' },
      { name: 'Living room, complete', about: 'Sofa, wall unit, lights and paint in one go.', rate: 185_000, unit: 'JOB', photo: 'living' },
      { name: 'Wardrobe with sliding doors', photo: 'bedroom' },
      { name: '3D design of a room', rate: 4500, unit: 'PIECE', photo: 'design' },
    ],
    work: ['kitchen', 'living', 'bedroom', 'design', 'flats', 'bungalow'],
  },
  {
    owner: 'Test Vendor 2', name: 'Test Electric and Paint House', address: 'Opposite the garden, Junagadh', opensAt: 540, closesAt: 1260, closedDays: [], pin: [21.5289, 70.4571], badge: 'WAITING', does: does(206, 211), areas: [0, 0],
    offers: [
      { name: 'Electrician comes to your home', about: 'Small repairs on the same day.', rate: 250, unit: 'VISIT' },
      { name: 'Wiring of a new house', rate: 45, unit: 'SQFT', photo: 'building' },
      { name: 'Wall paint, two coats', about: 'Paint and work, both in the rate.', rate: 18, unit: 'SQFT', photo: 'living' },
    ],
    work: ['house', 'living', 'office'],
  },
  {
    owner: 'Test Vendor 3', name: 'Test Tiles and Solar', address: 'Ring road, Junagadh', opensAt: 570, closesAt: 1170, closedDays: [0, 3], badge: 'REFUSED', does: does(210, 213), areas: [2, 5],
    offers: [
      { name: 'Floor tiles', rate: 65, unit: 'SQFT', photo: 'plan' },
      { name: 'Solar panels for the roof, 3 kW', about: 'With fitting and papers.', rate: 165_000, unit: 'JOB', photo: 'tower' },
    ],
    work: [],
  },
];

/** "Add test properties": only what is not there; what somebody wrote while trying it stays. */
export async function fillTestShops(database: DatabaseService, keeper: FileKeeper, people: { id: string; name: string }[], pictures: (names: TestPhoto[]) => Promise<Map<TestPhoto, { big: Buffer; small: Buffer }>>): Promise<void> {
  const why = { kind: 'system', reason: 'test shops' } as const;
  for (const { owner, does, areas, offers, work, pin, badge, ...said } of TEST_SHOPS) {
    const userId = people.find((p) => p.name === owner)?.id;
    if (!userId) continue;
    const place = pin && { lat: pin[0], lng: pin[1] };
    const shop = { ...said, ...place };
    if (place) await database.run(why, (db) => db.vendorShop.updateMany({ where: { userId, name: said.name, lat: null }, data: place }));
    const seen = await database.run(why, (db) => db.reraNumber.count({ where: { userId, kind: 'SHOP' } }));
    const empty = await database.run(why, async (db) => {
      const own = await db.vendorShop.findUnique({ where: { userId }, select: { id: true, name: true, _count: { select: { services: true, files: true } } } });
      if (own?.name) return own._count.services + own._count.files === 0 ? own.id : null;
      const { id: shopId } = await db.vendorShop.upsert({ where: { userId }, create: { userId, ...shop }, update: shop, select: { id: true } });
      const there = await db.listEntry.findMany({ where: { kind: 'AREA', parentId: JUNAGADH, hiddenAt: null }, orderBy: { nameEn: 'asc' }, take: 5, select: { id: true } });
      await db.vendorCategory.createMany({ data: does.map((categoryId) => ({ shopId, categoryId })), skipDuplicates: true });
      await db.vendorArea.createMany({ data: there.slice(...areas).map((a) => ({ shopId, areaId: a.id })), skipDuplicates: true });
      return shopId;
    });
    // A name or address that somebody changed while trying it: nothing is asked for it.
    const now = shopIdentity(await database.run(why, (db) => db.vendorShop.findUnique({ where: { userId }, select: { name: true, address: true } })));
    if (seen === 0 && now === shopIdentity(said)) {
      const decided = badge === 'WAITING' ? {} : { decidedAt: new Date(), reason: badge === 'REFUSED' ? 'Nobody was there at this address. Please write it exactly.' : null };
      await database.run(why, (db) => db.reraNumber.create({ data: { userId, kind: 'SHOP', number: now ?? '', status: badge, ...decided } }));
    }
    if (!empty) continue;
    const drawn = keeper.on ? await pictures([...new Set([...work, ...offers.flatMap((o) => o.photo ?? [])])]) : new Map<TestPhoto, never>();
    const keep = async (name?: TestPhoto) => {
      const picture = name && drawn.get(name);
      return picture ? keeper.keep(picture) : null;
    };
    const photos = await Promise.all(offers.map((o) => keep(o.photo)));
    const files = (await Promise.all(work.map(keep))).flatMap((f) => f ?? []);
    await database.run(why, async (db) => {
      for (const [i, { name, about, rate, unit }] of offers.entries()) await db.vendorService.create({ data: { name, about, rate, unit, shopId: empty, photoId: photos[i]?.id } });
      await db.vendorFile.createMany({ data: files.map((f, i) => ({ ...f, shopId: empty, kind: 'PHOTO', position: i + 1 })) });
    });
  }
}
