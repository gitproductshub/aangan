import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Db, DatabaseService, type DbActor } from '../src/database/database.service.js';
import type { AccountRole } from '../src/generated/prisma/client.js';
import { testConfig } from './test-config.js';

// Second wall (V5-24): even if a server check is missed, the database blocks other members' rows.
describe('database row-level security', () => {
  const database = new DatabaseService(testConfig());
  const system: DbActor = { kind: 'system', reason: 'test setup' };
  let alice: { id: string; role: AccountRole };
  let bob: { id: string; role: AccountRole };

  const member = (u: { id: string; role: AccountRole }): DbActor => ({
    kind: 'member',
    userId: u.id,
    role: u.role,
  });

  const createUser = (db: Db, role: AccountRole) => {
    const email = `t-${randomUUID()}@example.com`;
    return db.user.create({
      data: { role, fullName: 'Test', email, emailNormalized: email },
      select: { id: true, role: true },
    });
  };

  beforeAll(async () => {
    [alice, bob] = await database.run(system, async (db) => [
      await createUser(db, 'BROKER'),
      await createUser(db, 'CUSTOMER'),
    ]);
  });

  afterAll(async () => {
    await database.onModuleDestroy();
  });

  it('a member sees only their own account', async () => {
    const rows = await database.run(member(alice), (db) =>
      db.user.findMany({ where: { id: { in: [alice.id, bob.id] } }, select: { id: true } }),
    );
    expect(rows).toEqual([{ id: alice.id }]);
  });

  it("changing the id in a request does not open another member's data (no IDOR)", async () => {
    const other = await database.run(member(alice), (db) =>
      db.user.findUnique({ where: { id: bob.id } }),
    );
    expect(other).toBeNull();

    const changed = await database.run(member(alice), (db) =>
      db.user.updateMany({ where: { id: bob.id }, data: { fullName: 'Hacked' } }),
    );
    expect(changed.count).toBe(0);
  });

  it('a member cannot create rows for someone else', async () => {
    await expect(
      database.run(member(alice), (db) =>
        db.consent.create({ data: { userId: bob.id, document: 'TERMS', version: '1' } }),
      ),
    ).rejects.toThrow();
  });

  it('reserved old emails: a member sees and adds only rows of their own account (owner rule 19 Dec)', async () => {
    const mine = `h-${randomUUID()}`;
    const theirs = `h-${randomUUID()}`;
    await database.run(system, (db) =>
      db.retiredEmail.createMany({ data: [{ emailHash: mine, userId: alice.id }, { emailHash: theirs, userId: bob.id }] }),
    );
    const seen = await database.run(member(alice), (db) =>
      db.retiredEmail.findMany({ where: { emailHash: { in: [mine, theirs] } }, select: { emailHash: true } }),
    );
    expect(seen).toEqual([{ emailHash: mine }]);
    await expect(
      database.run(member(alice), (db) => db.retiredEmail.createMany({ data: [{ emailHash: `h-${randomUUID()}`, userId: bob.id }] })),
    ).rejects.toThrow();
    const freed = await database.run(member(alice), (db) => db.retiredEmail.deleteMany({ where: { emailHash: theirs } }));
    expect(freed.count).toBe(0);
  });

  it('backup codes: a member sees and adds only their own; Super Admin may remove them (2FA reset)', async () => {
    await database.run(member(alice), (db) => db.twoFactorBackupCode.create({ data: { userId: alice.id, codeHash: 'a' } }));
    const seen = (as: DbActor) => database.run(as, (db) => db.twoFactorBackupCode.count({ where: { userId: alice.id } }));
    expect([await seen(member(alice)), await seen(member(bob))]).toEqual([1, 0]);
    await expect(database.run(member(bob), (db) => db.twoFactorBackupCode.create({ data: { userId: alice.id, codeHash: 'b' } }))).rejects.toThrow();
    const remove = (as: DbActor) => database.run(as, (db) => db.twoFactorBackupCode.deleteMany({ where: { userId: alice.id } }));
    expect((await remove(member(bob))).count).toBe(0);
    expect((await remove({ kind: 'member', userId: randomUUID(), role: 'SUPER_ADMIN' })).count).toBe(1);
  });

  it('My notes: nobody else sees, changes or writes them, also no other Super Admin; none is ever deleted (Phase 2.8)', async () => {
    const boss = await database.run(system, (db) => createUser(db, 'SUPER_ADMIN'));
    const other: DbActor = { kind: 'member', userId: randomUUID(), role: 'SUPER_ADMIN' };
    await database.run(member(boss), (db) => db.adminNote.create({ data: { userId: boss.id, textEncrypted: 'x' } }));
    const seen = (as: DbActor) => database.run(as, (db) => db.adminNote.count({ where: { userId: boss.id } }));
    expect([await seen(member(boss)), await seen(other), await seen(member(alice))]).toEqual([1, 0, 0]);
    expect((await database.run(other, (db) => db.adminNote.updateMany({ where: { userId: boss.id }, data: { doneAt: new Date() } }))).count).toBe(0);
    await expect(database.run(other, (db) => db.adminNote.create({ data: { userId: boss.id, textEncrypted: 'y' } }))).rejects.toThrow();
    await expect(database.run(member(boss), (db) => db.adminNote.deleteMany({ where: { userId: boss.id } }))).rejects.toThrow();
  });

  it('Terms / Privacy: everybody reads the published ones; only Super Admin adds one or sees the draft; nobody changes one', async () => {
    const boss: DbActor = { kind: 'member', userId: randomUUID(), role: 'SUPER_ADMIN' };
    const texts = { terms: [], privacy: [] };
    const read = (as: DbActor) => database.run(as, (db) => db.policyVersion.count({ where: { number: 2 } }));
    expect([await read(member(alice)), await read(system)]).toEqual([1, 1]);
    for (const as of [member(alice), system]) {
      await expect(database.run(as, (db) => db.policyVersion.createMany({ data: [{ number: 1, version: 'v1', texts }] }))).rejects.toThrow();
      await expect(database.run(as, (db) => db.policyDraft.createMany({ data: [{ rev: 1, texts, savedAt: new Date() }] }))).rejects.toThrow();
    }
    for (const as of [member(alice), system, boss]) {
      await expect(database.run(as, (db) => db.policyVersion.updateMany({ where: { number: 2 }, data: { texts } }))).rejects.toThrow();
      await expect(database.run(as, (db) => db.policyVersion.deleteMany({ where: { number: 2 } }))).rejects.toThrow();
    }
    await database.run(boss, (db) => db.policyDraft.createMany({ data: [{ rev: 1, texts, savedAt: new Date() }], skipDuplicates: true }));
    const drafts = (as: DbActor) => database.run(as, (db) => db.policyDraft.count());
    expect([await drafts(member(alice)), await drafts(boss)]).toEqual([0, 1]);
    await database.run(boss, (db) => db.policyDraft.deleteMany({}));
    // The count of translated letters is only for the server itself.
    await expect(database.run(boss, (db) => db.translationUsage.create({ data: { month: '2000-01', characters: 0 } }))).rejects.toThrow();
  });

  it('with no actor nothing is visible', async () => {
    const rows = await database.run({ kind: 'member', userId: randomUUID(), role: 'CUSTOMER' }, (db) =>
      db.user.findMany({ where: { id: { in: [alice.id, bob.id] } } }),
    );
    expect(rows).toEqual([]);
  });

  it('Super Admin can see members', async () => {
    const admin = await database.run(system, (db) => createUser(db, 'SUPER_ADMIN'));
    const rows = await database.run(member(admin), (db) =>
      db.user.count({ where: { id: { in: [alice.id, bob.id] } } }),
    );
    expect(rows).toBe(2);
  });

  it('staff get no member access until their rules are added', async () => {
    const staff = await database.run(system, (db) => createUser(db, 'STAFF'));
    const rows = await database.run(member(staff), (db) =>
      db.user.count({ where: { id: { in: [alice.id, bob.id] } } }),
    );
    expect(rows).toBe(0);
  });

  it('the account role can never change (one account = one role)', async () => {
    await expect(
      database.run(system, (db) => db.user.update({ where: { id: alice.id }, data: { role: 'CUSTOMER' } })),
    ).rejects.toThrow(/role cannot be changed/);
  });

  it('consent records cannot be edited or deleted', async () => {
    const consent = await database.run(member(alice), (db) =>
      db.consent.create({ data: { userId: alice.id, document: 'PRIVACY', version: '2026-12-15' } }),
    );
    await expect(
      database.run(system, (db) =>
        db.consent.update({ where: { id: consent.id }, data: { version: 'changed' } }),
      ),
    ).rejects.toThrow();
    await expect(
      database.run(system, (db) => db.consent.delete({ where: { id: consent.id } })),
    ).rejects.toThrow();
  });

  it('audit log: anyone can add, only Super Admin can read, nobody can change', async () => {
    const id = randomUUID();
    // createMany = insert without reading the row back (a member may write but not read audit entries).
    await database.run(member(alice), (db) =>
      db.auditLog.createMany({
        data: [{ id, actorUserId: alice.id, actorRole: alice.role, action: 'test.event' }],
      }),
    );
    const seenByMember = await database.run(member(alice), (db) =>
      db.auditLog.findUnique({ where: { id } }),
    );
    expect(seenByMember).toBeNull();

    const seenBySystem = await database.run(system, (db) => db.auditLog.findUnique({ where: { id } }));
    expect(seenBySystem?.action).toBe('test.event');

    await expect(
      database.run(system, (db) => db.auditLog.delete({ where: { id } })),
    ).rejects.toThrow();
  });

  it('every request runs as the restricted app role', async () => {
    const [row] = await database.run(member(alice), (db) =>
      db.$queryRaw<{ current_user: string }[]>`SELECT current_user`,
    );
    expect(row?.current_user).toBe('aangan_app');
  });

  it('customer start: every customer only their own answers; nobody writes for somebody else, also not Super Admin', async () => {
    await database.run(member(bob), (db) => db.customerProfile.create({ data: { userId: bob.id, kinds: ['BUYER'] } }));
    const count = (by: DbActor) => database.run(by, (db) => db.customerProfile.count({ where: { userId: bob.id } }));
    expect(await count(member(bob))).toBe(1);
    expect(await count(member(alice))).toBe(0);
    const admin = await database.run(system, (db) => createUser(db, 'SUPER_ADMIN'));
    expect(await count(member(admin))).toBe(1);
    for (const by of [alice, admin]) {
      const changed = await database.run(member(by), (db) => db.customerProfile.updateMany({ where: { userId: bob.id }, data: { mode: 'SELL' } }));
      expect(changed.count).toBe(0);
    }
    // Only a customer has such a row.
    await expect(database.run(member(alice), (db) => db.customerProfile.create({ data: { userId: alice.id } }))).rejects.toThrow();
  });

  it('listings: only the owner and Super Admin; nobody adds one for somebody else, and an owner cannot make it Live', async () => {
    const mine = await database.run(member(bob), (db) => db.listing.create({ data: { ownerId: bob.id } }));
    const count = (by: DbActor) => database.run(by, (db) => db.listing.count({ where: { id: mine.id } }));
    expect(await count(member(bob))).toBe(1);
    expect(await count(member(alice))).toBe(0);
    await expect(database.run(member(alice), (db) => db.listing.create({ data: { ownerId: bob.id } }))).rejects.toThrow();
    expect((await database.run(member(alice), (db) => db.listing.updateMany({ where: { id: mine.id }, data: { bhk: 2 } }))).count).toBe(0);
    await expect(database.run(member(bob), (db) => db.listing.update({ where: { id: mine.id }, data: { status: 'LIVE' } }))).rejects.toThrow();
    // Its photos: the same, and nobody puts one into the property of somebody else.
    const photo = (ownerId: string) => ({ data: { listingId: mine.id, ownerId, kind: 'PHOTO', position: 1, bytes: 1 } });
    const { id } = await database.run(member(bob), (db) => db.listingFile.create(photo(bob.id)));
    expect(await database.run(member(alice), (db) => db.listingFile.count({ where: { id } }))).toBe(0);
    await expect(database.run(member(alice), (db) => db.listingFile.create(photo(alice.id)))).rejects.toThrow();
  });
});
