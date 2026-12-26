import 'reflect-metadata';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { sealedDeal } from '../src/broker/deals.service.js';
import { sealedCustomer, sealWords } from '../src/broker/broker-book.js';
import { sealedContact, sealedProperty } from '../src/broker/diary/diary-shapes.js';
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
    // Warm up (first requests open database connections).
    for (const path of Object.keys(BUDGET_MS)) await fetch(`${base}${path}`, { headers: { cookie } });
  });
  afterAll(async () => {
    await admin.end();
    await app.close();
  });

  for (const [path, budget] of [...Object.entries(BUDGET_MS), ...Object.entries(ADMIN_BUDGET_MS), ...Object.entries(BROKER_BUDGET_MS)]) {
    it(`${path}: p95 under ${budget} ms`, async () => {
      const measured = await p95(`${base}${path}`, path in ADMIN_BUDGET_MS ? adminCookie : path in BROKER_BUDGET_MS ? brokerCookie : cookie);
      expect(measured, `${path} p95 ${measured.toFixed(1)} ms (budget ${budget})`).toBeLessThan(budget);
    }, 60_000);
  }
});
