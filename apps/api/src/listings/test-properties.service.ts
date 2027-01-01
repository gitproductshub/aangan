import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { Inject, Injectable } from '@nestjs/common';
import { fillTestAgreements } from '../agreements/test-agreements.js';
import { fillTestNeeds } from '../agreements/test-needs.js';
import { fillTestEnquiries } from '../enquiries/test-enquiries.js';
import { fillTestNetwork } from '../agreements/test-network.js';
import { fillTestSales } from '../agreements/test-sales.js';
import { fillTestShares } from '../agreements/test-shares.js';
import { fillTestWorks } from '../agreements/test-works.js';
import { writeAudit } from '../audit/audit.js';
import type { AuthMember } from '../auth/auth.service.js';
import { withTests } from '../admin/members.service.js';
import { TestPanelService } from '../auth/test-panel.service.js';
import { TwoFactorService } from '../auth/two-factor.service.js';
import { fillTestDiary } from '../broker/diary/test-diary.js';
import { fillTestBook, fillTestDeals } from '../broker/test-book.js';
import { encryptText } from '../common/crypto.js';
import { fillTestLands } from '../developer/test-lands.js';
import { fillTestLocker } from '../developer/test-locker.js';
import { fillTestPartners } from '../developer/test-partners.js';
import { fillTestWork } from '../developer/test-work.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type DbActor } from '../database/database.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { fillTestLeads } from '../projects/test-leads.js';
import { fillTestProjects } from '../projects/test-projects.js';
import { LiveEvents } from '../live/live-events.js';
import { FILE_STORAGE, type FileStorage } from '../storage/storage.types.js';
import { FileKeeper, type KeptPhoto } from './file-keeper.service.js';
import { goesLive } from './listing-life.js';
import { fillTestHelp } from '../support-content/test-help.js';
import { fillTestComplaints } from '../complaints/test-complaints.js';
import { fillTestPlans } from '../payments/test-plans.js';
import { fillTestTalks } from '../care/test-talks.js';
import { fillTestTickets } from '../tickets/test-tickets.js';
import { fillTestShops } from '../vendor/test-shops.js';
import { JUNAGADH, TEST_BROKERS, TEST_COMPANIES, TEST_PROPERTIES, type TestPhoto, type TestProperty } from './test-properties.js';

const SYSTEM: DbActor = { kind: 'system', reason: 'test properties' };
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** "Add test properties" of Switch panel (owner, 25/12/2026): ready ones for the test accounts, so he can try everything without writing them himself. */
@Injectable()
export class TestPropertiesService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage | null,
    private readonly database: DatabaseService,
    private readonly twoFactor: TwoFactorService,
    private readonly tests: TestPanelService,
    private readonly keeper: FileKeeper,
    private readonly live: LiveEvents,
  ) {}

  /** Puts in what is not there; what was tried out with the others stays as it is. */
  async fill(admin: AuthMember): Promise<number> {
    await this.twoFactor.requireFresh(admin);
    await this.tests.numbers();
    await fillTestPlans(this.database, await this.tests.accounts());
    await this.profiles();
    await this.companies();
    await this.team();
    await fillTestShops(this.database, this.keeper, await this.tests.accounts(), (names) => this.pictures(names));
    const there = await this.database.run(SYSTEM, (db) => db.listing.findMany({ where: { isTest: true, deletedAt: null }, select: { description: true } }));
    const missing = TEST_PROPERTIES.filter((p) => !there.some((l) => l.description === p.data.description));
    if (missing.length > 0) await this.properties(admin, missing);
    await this.books();
    const projects = await fillTestProjects(this.database, this.keeper, await this.tests.accounts(), (names) => this.pictures(names));
    await fillTestLands(this.database, this.config.hashSecret, await this.tests.accounts());
    await fillTestWork(this.database, this.config.hashSecret, await this.tests.accounts());
    await fillTestLocker(this.database, this.storage, this.config.hashSecret, await this.tests.accounts(), withTests(admin));
    await fillTestPartners(this.database, this.config.hashSecret, await this.tests.accounts());
    await fillTestAgreements(this.database, this.config.hashSecret, await this.tests.accounts());
    await fillTestShares(this.database, this.config.hashSecret, await this.tests.accounts());
    await fillTestWorks(this.database, this.config.hashSecret, await this.tests.accounts());
    await fillTestNetwork(this.database, this.config.hashSecret, await this.tests.accounts());
    await fillTestNeeds(this.database, this.config, await this.tests.accounts());
    await fillTestEnquiries(this.database, this.config.hashSecret, await this.tests.accounts());
    await fillTestLeads(this.database, this.config.hashSecret, await this.tests.accounts());
    await fillTestSales(this.database, this.config.hashSecret, await this.tests.accounts());
    await fillTestTickets(this.database, this.config.hashSecret, await this.tests.accounts());
    await fillTestTalks(this.database, this.config.hashSecret, await this.tests.accounts());
    await fillTestComplaints(this.database, this.config.hashSecret, await this.tests.accounts());
    await fillTestHelp(this.database, await this.tests.accounts());
    return missing.length + projects;
  }

  private async properties(admin: AuthMember, missing: TestProperty[]): Promise<void> {
    const accounts = await this.tests.accounts();
    const pictures = await this.pictures([...new Set(missing.flatMap((p) => p.photos))]);
    for (const account of accounts) {
      const role = account.role;
      if (role !== 'CUSTOMER' && role !== 'BROKER' && role !== 'DEVELOPER') continue;
      const own = missing.filter((p) => account.name.endsWith(` ${p.owner}`) && role === (p.developer ? 'DEVELOPER' : p.whose ? 'BROKER' : 'CUSTOMER'));
      if (own.length === 0) continue;
      const kept = this.keeper.on ? await Promise.all(own.map((p) => Promise.all(p.photos.map((name) => this.keeper.keep(pictures.get(name)!))))) : own.map(() => []);
      await this.write(account.id, role, own, kept);
      this.live.tell(account.id, 'listings');
    }
    await this.database.run(SYSTEM, (db) => writeAudit(db, { actorUserId: admin.userId, actorRole: admin.role, action: 'test.fill', entityType: 'listing', details: { properties: missing.length } }));
  }

  /** Customers, deals and private diary of the first test broker (Phase 5.3 to 5.5); the second one has two customers (test-needs.ts), the others start with an empty book. */
  private async books(): Promise<void> {
    const broker = (await this.tests.accounts()).find((a) => a.role === 'BROKER' && a.name.endsWith(' 1'));
    if (!broker) return;
    await this.database.run({ kind: 'member', userId: broker.id, role: 'BROKER' }, async (db) => {
      await fillTestBook(db, this.config.hashSecret, broker.id);
      await fillTestDeals(db, this.config.hashSecret, broker.id);
    });
    const [photo] = TEST_PROPERTIES.flatMap((p) => p.photos);
    await fillTestDiary(this.database, this.storage, this.config.hashSecret, broker.id, async () => (await this.pictures([photo!])).get(photo!)!);
  }

  /** What everybody sees of the test brokers (Phase 5.1). The third one has written nothing yet: his form is tried out empty. */
  private async profiles(): Promise<void> {
    const brokers = (await this.tests.accounts()).filter((a) => a.role === 'BROKER');
    await this.database.run(SYSTEM, async (db) => {
      const areas = await db.listEntry.findMany({ where: { kind: 'AREA', parentId: JUNAGADH, hiddenAt: null }, orderBy: { nameEn: 'asc' }, take: 5, select: { id: true } });
      for (const [at, { since, from, to, ...profile }] of TEST_BROKERS.entries()) {
        const userId = brokers.find((b) => b.name.endsWith(` ${at + 1}`))?.id;
        if (!userId || (await db.brokerProfile.count({ where: { userId } })) > 0) continue;
        await db.brokerProfile.create({ data: { userId, ...profile, sinceYear: new Date().getFullYear() - since, areas: { create: areas.slice(from, to).map((a) => ({ areaId: a.id })) } } });
      }
    });
  }

  /** What everybody sees of the test builders (Phase 6.1) and developers (Phase 7.1). The third one of each has written nothing yet: the form is tried out empty. */
  private async companies(): Promise<void> {
    const accounts = await this.tests.accounts();
    await this.database.run(SYSTEM, async (db) => {
      for (const { owner, rera, ...company } of TEST_COMPANIES) {
        const ownerId = accounts.find((a) => a.name === owner)?.id;
        if (!ownerId || (await db.company.count({ where: { ownerId, name: { not: null } } })) > 0) continue;
        await db.company.upsert({ where: { ownerId }, create: { ownerId, ...company }, update: company });
        if (rera && (await db.reraNumber.count({ where: { userId: ownerId } })) === 0) await db.reraNumber.create({ data: { userId: ownerId, number: rera, status: 'VERIFIED', decidedAt: new Date() } });
      }
    });
  }

  /** The team of the first test company: a manager and two of Sales (Phase 6.4). Who was taken out while trying it comes back. */
  private async team(): Promise<void> {
    const people = (await this.tests.accounts()).filter((a) => a.role === 'BUILDER');
    const ownerId = people.find((b) => b.name === 'Test Builder 1')?.id;
    await this.database.run(SYSTEM, async (db) => {
      const company = ownerId && (await db.company.findUnique({ where: { ownerId }, select: { id: true } }));
      if (!company) return;
      for (const { id: userId, name } of people) {
        const role = /^Test Builder 1 (Manager|Sales)/.exec(name)?.[1]?.toUpperCase();
        if (!role || (await db.companyMember.count({ where: { userId, leftAt: null } })) > 0) continue;
        await db.companyMember.create({ data: { companyId: company.id, userId, role, name, emailHash: `test:${userId}`, emailEncrypted: '', joinedAt: new Date() } });
      }
    });
  }

  /** As the owner would write them (the database takes them only from him), then decided as if Super Admin had. */
  private async write(ownerId: string, role: 'CUSTOMER' | 'BROKER' | 'DEVELOPER', own: TestProperty[], kept: KeptPhoto[][]): Promise<void> {
    const made = await this.database.run({ kind: 'member', userId: ownerId, role }, async (db) => {
      const ids: string[] = [];
      for (const [at, { data, area, pin, as, whose, twin, hints }] of own.entries()) {
        const known = await db.listEntry.findFirst({ where: { kind: 'AREA', parentId: data.cityId, nameEn: { equals: area, mode: 'insensitive' } }, select: { id: true } });
        const address = encryptText(this.config.hashSecret, 'listing-address', `Test house ${at + 1}, ${area}, Junagadh`);
        const { id } = await db.listing.create({ data: { ...data, ownerId, ...(known ? { areaId: known.id } : { areaText: area }), addressEncrypted: address, lat: pin[0], lng: pin[1], sentAt: sentAt(as) }, select: { id: true } });
        await db.listingFile.createMany({ data: (kept[at] ?? []).map((photo, i) => ({ ...photo, listingId: id, ownerId, kind: 'PHOTO', position: i + 1, look: lookOf(`${twin ?? id}/${i}`), hints: hints ?? [], lookedAt: new Date() })) });
        if (whose) await db.listingOwner.create({ data: { listingId: id, brokerId: ownerId, ...(whose === 'MINE' ? { whose } : { whose: 'OWNER', nameEncrypted: this.seal(whose.name), phoneEncrypted: whose.phone && this.seal(whose.phone) }) } });
        ids.push(id);
      }
      return ids;
    });
    await this.database.run(SYSTEM, async (db) => {
      for (const [at, id] of made.entries()) for (const data of steps(own[at]!.as)) await db.listing.update({ where: { id }, data });
    });
  }

  private seal(text: string): string {
    return encryptText(this.config.hashSecret, 'listing-owner', text);
  }

  private async pictures(names: TestPhoto[]): Promise<Map<TestPhoto, { big: Buffer; small: Buffer }>> {
    const read = (file: string) => readFile(new URL(`../../data/test-photos/${file}.webp`, import.meta.url));
    return new Map(await Promise.all(names.map(async (name) => [name, { big: await read(name), small: await read(`${name}-small`) }] as const)));
  }
}

/** A fingerprint of its own: the pictures of the test properties repeat. */
const lookOf = (key: string) => createHash('sha256').update(key).digest().readBigInt64BE();
const ago = (ms: number) => new Date(Date.now() - ms);
const sentAt = (as: TestProperty['as']) => as === 'DRAFT' || as === 'BY_AANGAN' ? null : ago(as === 'WAITING' ? 2 * HOUR : as === 'LATE' ? 30 * HOUR : 16 * DAY);
/** From a draft to where it shall stand, one step after the other: the database notes what was approved (listings_decided). */
function steps(as: TestProperty['as']): Prisma.ListingUpdateInput[] {
  if (as === 'DRAFT') return [];
  if (as === 'BY_AANGAN') return [{ byStaff: true }];
  if (as === 'WAITING' || as === 'LATE') return [{ status: 'WAITING' }];
  if (as === 'REJECTED') return [{ status: 'WAITING' }, { status: 'REJECTED', rejectReason: 'Please add photos of the rooms.' }];
  // "Still available?" is asked every 15 days.
  const live = goesLive(ago(as === 'ASK' ? 15 * DAY + HOUR : 2 * DAY));
  if (as === 'HELD') return [live, { heldAt: ago(HOUR), heldReason: 'Somebody else says that it is his. We are asking.' }];
  return as === 'SOLD' ? [live, { status: 'SOLD', soldAt: ago(DAY) }] : [live];
}
