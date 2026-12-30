import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { sealedDeal } from '../src/broker/deals.service.js';
import { sealedCustomer, sealWords } from '../src/broker/broker-book.js';
import { sealedContact, sealedProperty } from '../src/broker/diary/diary-shapes.js';
import { encryptText } from '../src/common/crypto.js';
import { DatabaseService } from '../src/database/database.service.js';
import { memberWithSessions } from './session-helpers.js';
import { testConfig } from './test-config.js';

/**
 * Speed budget (CLAUDE.md section 21 point 7): the p95 answer time of the most used API routes, measured on the CI
 * database. A slower answer fails CI (blocks the merge). Budgets grow with each Part's new lists (SCALE-PLAN: health /
 * simple screens p95 under 500 ms on the live server; CI has no network in between, so its budget is tighter).
 */
/** Super Admin lists (Phase 2.1). */
const ADMIN_BUDGET_MS: Record<string, number> = {
  '/api/v1/admin/members': 200,
  '/api/v1/admin/members?limit=100': 250,
  '/api/v1/admin/members/summary': 200,
  '/api/v1/admin/approvals': 200,
  '/api/v1/admin/approvals/summary': 200,
  '/api/v1/admin/dashboard': 250,
  '/api/v1/admin/todo': 200,
  '/api/v1/admin/todo/counts': 200,
  '/api/v1/admin/policy': 200,
  '/api/v1/admin/policy/versions': 200,
};
/** The panel of a broker (Phase 5.3), with 200 customers and 200 deals in his book. */
const BROKER_BUDGET_MS: Record<string, number> = {
  '/api/v1/broker/customers?q=te': 200,
  '/api/v1/broker/customers/day': 200,
  '/api/v1/broker/deals?show=ALL': 200,
  '/api/v1/broker/diary/contacts?q=te': 200,
  '/api/v1/broker/diary/property': 200,
  '/api/v1/broker/diary/reminders': 300,
  '/api/v1/broker/deals/summary': 200,
  '/api/v1/broker/dashboard?period=year': 300,
  '/api/v1/broker/reports': 300,
  '/api/v1/network?q=road': 200,
  '/api/v1/network/mine': 200,
  // The project of 1,000 units below, given to him (Phase 6.6): `ID` is the agreement here.
  '/api/v1/agreements/projects': 200,
  '/api/v1/agreements/ID/units?limit=50': 200,
  // For all brokers, his customers and the commission of it (Phase 6.7).
  '/api/v1/network/projects?limit=50': 200,
  '/api/v1/agreements/ID/customers?limit=50': 200,
  '/api/v1/agreements/ID/deals?limit=50': 200,
};
const REQUESTS = 200;
const PARALLEL = 10;
const BUDGET_MS: Record<string, number> = {
  '/api/v1/health': 50,
  '/api/v1/auth/login-options': 150,
  '/api/v1/policy?locale=gu': 150,
  '/api/v1/auth/session': 150,
  '/api/v1/account/profile': 150,
  // The public website (Phase 4.6).
  '/api/v1/site/home': 200,
  '/api/v1/site/properties?purpose=SELL&q=road&sort=CHEAP': 200,
  '/api/v1/site/map?purpose=SELL': 200,
  '/api/v1/site/brokers': 200,
  '/api/v1/site/builders': 200,
  '/api/v1/site/vendors': 200,
  '/api/v1/site/home-setup': 200,
  '/api/v1/site/projects': 200,
};
/** A shop with 300 enquiries (Phase 8.8). */
const VENDOR_BUDGET_MS: Record<string, number> = {
  '/api/v1/vendor/dashboard': 250,
  '/api/v1/vendor/shop': 200,
  '/api/v1/enquiries?side=in': 200,
};
/** A company with a project of 1,000 units (Phase 6.3) and 300 customers (Phase 6.5): `ID` is that project. */
const BUILDER_BUDGET_MS: Record<string, number> = {
  '/api/v1/builder/projects': 200,
  '/api/v1/builder/team': 200,
  '/api/v1/builder/projects/ID/units?limit=50': 200,
  '/api/v1/builder/projects/ID/to-share': 300,
  '/api/v1/builder/projects/ID/brokers': 200,
  '/api/v1/builder/projects/ID/vendors': 200,
  '/api/v1/builder/projects/ID/vendors/choose': 200,
  '/api/v1/builder/brokers': 200,
  '/api/v1/builder/deals': 200,
  '/api/v1/site/projects/ID': 200,
  '/api/v1/builder/dashboard': 300,
  '/api/v1/builder/reports': 200,
  '/api/v1/builder/leads': 200,
  '/api/v1/builder/leads/numbers': 200,
  // 300 visits at once, each with a name to decrypt: as heavy as 100 members.
  '/api/v1/builder/visits?from=2027-01-01&days=42': 250,
};

async function p95(url: string, cookie: string): Promise<number> {
  const times: number[] = [];
  let next = 0;
  const worker = async () => {
    while (next < REQUESTS) {
      next++;
      const started = performance.now();
      const res = await fetch(url, { headers: { cookie } });
      await res.arrayBuffer();
      if (!res.ok) throw new Error(`${url} answered ${res.status}`);
      times.push(performance.now() - started);
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));
  times.sort((a, b) => a - b);
  return times[Math.floor(times.length * 0.95)] ?? Infinity;
}

describe('API speed budget (p95)', { retry: 1 }, () => {
  let app: INestApplication;
  let admin: pg.Client;
  let base: string;
  let cookie: string;
  let adminCookie: string;
  let brokerCookie: string;
  let builderCookie: string;
  let vendorCookie: string;
  let project: string;
  let agreement: string;

  beforeAll(async () => {
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000' });
    app = await createApp(config);
    await app.listen(0, '127.0.0.1');
    base = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;
    admin = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await admin.connect();
    cookie = (await memberWithSessions(admin, config.hashSecret)).cookies[0] ?? '';
    adminCookie = (await memberWithSessions(admin, config.hashSecret, { role: 'SUPER_ADMIN' })).cookies[0] ?? '';
    const broker = await memberWithSessions(admin, config.hashSecret, { role: 'BROKER' });
    brokerCookie = broker.cookies[0] ?? '';
    const book = Array.from({ length: 200 }, () => ({ brokerId: broker.id, callAt: new Date(), ...sealedCustomer(config.hashSecret, { name: 'Test Buyer', phone: null, purpose: 'SELL', typeId: null, areaText: null, bhk: 3, max: 4_500_000 }) }));
    await app.get(DatabaseService).run({ kind: 'member', userId: broker.id, role: 'BROKER' }, async (db) => {
      await db.brokerCustomer.createMany({ data: book });
      await db.brokerDeal.createMany({ data: Array.from({ length: 200 }, () => ({ brokerId: broker.id, ...sealedDeal(config.hashSecret, { kind: 'BUY', name: 'Test Buyer', customerId: null, listingId: null, place: 'Test place', amount: 4_500_000, feeKind: 'PERCENT', fee: 1, note: null }) })) });
      await db.brokerContact.createMany({ data: Array.from({ length: 1000 }, () => ({ brokerId: broker.id, ...sealedContact(config.hashSecret, { kind: 'CLIENT', name: 'Test Contact', phone: null }) })) });
      await db.brokerProperty.createMany({ data: Array.from({ length: 200 }, () => ({ brokerId: broker.id, ...sealedProperty(config.hashSecret, { purpose: 'SELL', typeId: '01992000-0000-7000-8000-000000000101', place: 'Test place', address: null, price: 4_500_000, size: null, unit: null, bhk: 3, note: null }) })) });
      await db.brokerNote.createMany({ data: Array.from({ length: 200 }, () => ({ brokerId: broker.id, textEncrypted: sealWords(config.hashSecret, 'Test words'), remindAt: new Date() })) });
    });
    const builder = await memberWithSessions(admin, config.hashSecret, { role: 'BUILDER' });
    builderCookie = builder.cookies[0] ?? '';
    const send = async (path: string, body: object, as = builderCookie) => {
      const res = await fetch(`${base}/api/v1/${path}`, { method: 'POST', headers: { cookie: as, 'content-type': 'application/json', 'idempotency-key': randomUUID() }, body: JSON.stringify(body) });
      if (!res.ok) throw new Error(`${path} answered ${res.status}: ${await res.text()}`);
      return res;
    };
    await admin.query(`UPDATE users SET city = 'Junagadh' WHERE id = $1`, [builder.id]);
    await send('builder/company', { name: 'Test Speed Homes', since: 2008, about: null, address: null });
    project = ((await (await send('builder/projects', { name: 'Speed Heights', kinds: ['FLAT'], stage: 'READY', readyBy: null })).json()) as { id: string }).id;
    for (let block = 1; block <= 5; block++) await send(`builder/projects/${project}/units`, { kind: 'FLAT', bhk: 2, area: 950, price: 3_850_000, names: Array.from({ length: 200 }, (_, i) => `${block}-${i + 1}`) });
    await send(`builder/projects/${project}/save`, { areaText: 'Zanzarda Road', address: 'Near the ring road', step: 'check' });
    await app.get(DatabaseService).run({ kind: 'member', userId: builder.id, role: 'BUILDER' }, (db) => db.projectFile.create({ data: { projectId: project, kind: 'PHOTO', position: 1, bytes: 1000, width: 1200, height: 900 } }));
    await app.get(DatabaseService).run({ kind: 'member', userId: builder.id, role: 'BUILDER' }, async (db) => {
      const { companyId } = await db.project.findUniqueOrThrow({ where: { id: project }, select: { companyId: true } });
      const seal = (text: string) => encryptText(config.hashSecret, 'project-lead', text);
      await db.projectLead.createMany({ data: Array.from({ length: 300 }, () => ({ companyId, projectId: project, source: 'OWN', nameEncrypted: seal('Test Buyer'), phoneEncrypted: seal('9876543210'), assignedTo: builder.id, addedBy: builder.id })) });
      const leads = await db.projectLead.findMany({ where: { projectId: project }, select: { id: true } });
      await db.projectVisit.createMany({ data: leads.map(({ id }, i) => ({ leadId: id, at: new Date(Date.UTC(2027, 0, 1 + (i % 40), 5, 30)), state: 'AGREED', by: 'COMPANY' })) });
    });
    await send(`builder/projects/${project}/send`, {});
    await send(`admin/projects/${project}/approve`, {}, adminCookie);
    await admin.query(`UPDATE users SET city = 'Junagadh', full_name = 'Test Speed Broker' WHERE id = $1`, [broker.id]);
    const { items } = (await (await fetch(`${base}/api/v1/brokers?projectId=${project}&q=Test%20Speed`, { headers: { cookie: builderCookie } })).json()) as { items: { pick: string }[] };
    const ticks = { terms: 3, money: 2, lang: 'en' };
    agreement = ((await (await send(`builder/projects/${project}/brokers`, { unitIds: null, pick: items[0]?.pick, terms: { feeKind: 'PERCENT', fee: 2, days: 90, exclusive: false, words: null }, ticks })).json()) as { id: string }).id;
    await send(`agreements/${agreement}/accept`, { no: 1, ticks }, brokerCookie);
    const vendor = await memberWithSessions(admin, config.hashSecret, { role: 'VENDOR' });
    vendorCookie = vendor.cookies[0] ?? '';
    await admin.query(`UPDATE users SET city = 'Junagadh' WHERE id = $1`, [vendor.id]);
    await send('vendor/shop', { name: 'Test Speed Shop', address: null, opensAt: null, closesAt: null, closedDays: [], categoryIds: ['01992000-0000-7000-8000-000000000203'], areaIds: [] }, vendorCookie);
    // Joined last week: 300 new ones at once would be news for every Super Admin that the tests before this one left here.
    await admin.query(
      `WITH asked AS (INSERT INTO users (id, role, status, full_name, email, email_normalized, created_at, updated_at) SELECT gen_random_uuid(), 'CUSTOMER', 'ACTIVE', 'Test Asker', 'asker' || k || '-' || $1::text || '@example.com', 'asker' || k || '-' || $1::text || '@example.com', now() - interval '7 days', now() FROM generate_series(1, 300) k RETURNING id)
       INSERT INTO enquiries (id, shop_id, from_id, to_id, updated_at) SELECT gen_random_uuid(), s.id, a.id, s.user_id, now() FROM asked a, vendor_shops s WHERE s.user_id = $1::uuid`,
      [vendor.id],
    );
    // Warm up (first requests open database connections).
    for (const path of Object.keys(BUDGET_MS)) await fetch(`${base}${path}`, { headers: { cookie } });
  });
  afterAll(async () => {
    await admin.end();
    await app.close();
  });

  for (const [path, budget] of [...Object.entries(BUDGET_MS), ...Object.entries(ADMIN_BUDGET_MS), ...Object.entries(BROKER_BUDGET_MS), ...Object.entries(BUILDER_BUDGET_MS), ...Object.entries(VENDOR_BUDGET_MS)]) {
    it(`${path}: p95 under ${budget} ms`, async () => {
      const measured = await p95(`${base}${path.replace('ID', path in BROKER_BUDGET_MS ? agreement : project)}`, path in VENDOR_BUDGET_MS ? vendorCookie : path in BUILDER_BUDGET_MS ? builderCookie : path in ADMIN_BUDGET_MS ? adminCookie : path in BROKER_BUDGET_MS ? brokerCookie : cookie);
      expect(measured, `${path} p95 ${measured.toFixed(1)} ms (budget ${budget})`).toBeLessThan(budget);
    }, 60_000);
  }
});
