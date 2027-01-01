import type { TestPerson } from '../agreements/test-agreements.js';
import type { DatabaseService, Db } from '../database/database.service.js';

const SYSTEM = { kind: 'system', reason: 'plans of the test accounts' } as const;
const DAY = 24 * 60 * 60_000;
/** Who is in a demo: one that ends soon and one that is over (Phase 9.9), so many days from now; null = it never ends. */
const DEMOS: Record<string, number | null> = { 'Test Broker 4': null, 'Test Builder 3': null, 'Test Developer 3': null, 'Test Vendor 4': null, 'Test Vendor 5': 2, 'Test Developer 4': -4 };
/** Waits for the yes of Aangan (Phase 9.4): with him nothing of this is tried. */
const WAITS = 'Test Broker 5';
const DEMO_DAYS = 15;
/** A plan that ends soon, and one that is over (Phase 11.8). */
const PLANS: Record<string, number> = { 'Test Customer 6': 2, 'Test Vendor 7': 2, 'Test Broker 7': -1 };

/** "Add test properties": days that end go on ending, so they begin anew each time. Whoever bought a plan meanwhile keeps it. */
export async function fillTestPlans(database: DatabaseService, people: TestPerson[]): Promise<void> {
  await database.run(SYSTEM, async (db) => {
    for (const person of people) {
      const demo = DEMOS[person.name];
      const plan = PLANS[person.name];
      if (typeof demo === 'number') await db.user.updateMany({ where: { id: person.id, status: { in: ['DEMO', 'DEMO_EXPIRED'] } }, data: demoOf(demo) });
      if (plan !== undefined && (await db.subscription.count({ where: { userId: person.id, paymentId: { not: null }, state: { not: 'OFF' } } })) === 0) await planOf(db, person.id, plan);
    }
  });
}

/** "Empty": every test account has the plan or the demo again that it began with. What they paid stays on the list of payments; only the plans and the places of it are off. */
export async function emptyTestPlans(database: DatabaseService, people: TestPerson[]): Promise<void> {
  const of = { isTest: true, userId: { in: people.map((p) => p.id) } };
  await database.run(SYSTEM, async (db) => {
    await db.subscription.updateMany({ where: { ...of, paymentId: { not: null }, state: { not: 'OFF' } }, data: { state: 'OFF' } });
    await db.payment.updateMany({ where: { ...of, state: 'NEW' }, data: { state: 'CANCELLED' } });
    await db.payment.updateMany({ where: { ...of, state: 'WAITING' }, data: { state: 'EXPIRED' } });
    // All of these: on a test property Super Admin puts nothing himself.
    const now = new Date();
    await db.featuredSpot.updateMany({ where: { isTest: true, endedAt: null }, data: { endedAt: now, pendingId: null, keptUntil: null } });
    const ads = { where: { isTest: true, ownerId: of.userId, deletedAt: null }, data: { deletedAt: now, shown: false } };
    await db.siteBanner.updateMany(ads);
    await db.siteEvent.updateMany(ads);
    for (const { id, name } of people) {
      const where = { id, isTest: true, status: { in: ['ACTIVE' as const, 'DEMO' as const, 'DEMO_EXPIRED' as const] } };
      const demo = DEMOS[name];
      if (name !== WAITS) await db.user.updateMany({ where, data: demo === undefined ? { status: 'ACTIVE' } : demo === null ? { status: 'DEMO', demoEndsAt: null } : demoOf(demo) });
      if (PLANS[name] !== undefined) await planOf(db, id, PLANS[name]);
    }
  });
}

/** So many days from now until the end; over already = the clock closes it within a minute. */
function demoOf(days: number) {
  const demoEndsAt = new Date(Date.now() + days * DAY);
  return { status: 'DEMO' as const, demoStartedAt: new Date(demoEndsAt.getTime() - DEMO_DAYS * DAY), demoEndsAt };
}
async function planOf(db: Db, userId: string, days: number): Promise<void> {
  const endsAt = new Date(Date.now() + days * DAY);
  await db.subscription.updateMany({ where: { userId, paymentId: null, state: 'FIXED' }, data: { startsAt: new Date(endsAt.getTime() - 30 * DAY), endsAt, overAt: null } });
  await db.user.updateMany({ where: { id: userId, status: 'DEMO_EXPIRED' }, data: { status: 'ACTIVE' } });
}
