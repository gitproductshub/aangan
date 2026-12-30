import 'reflect-metadata';
import { randomInt, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { supportDue } from '@aangan/validation';
import { createApp } from '../src/bootstrap.js';
import { encryptText, keyedHash } from '../src/common/crypto.js';
import { MessagingService } from '../src/messaging/messaging.service.js';
import { TicketCloserService } from '../src/tickets/ticket-closer.service.js';
import { memberWithSessions, staffWith } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
const WHY = 'We work longer now';
const DAY = 24 * 3_600_000;
const FIRST = {
  time: { opens: 10, closes: 19, days: [1, 2, 3, 4, 5, 6] },
  answer: { urgent: 2, normal: 9, closeDays: 7 },
  kinds: { urgent: [], off: [] },
  // Without a number of its own WhatsApp has the one of the calls.
  numbers: { phone: '+919000000001', whatsapp: '+919000000001' },
  staff: { days: 7, late: 0 },
};

// "Support settings" (P1; Phase 10.10): the hours, the promised time, the kinds, the numbers, the limits of staff, and when a late ticket goes up.
describe('Settings of support (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let admin: Person;
  let member: Person;
  const get = (path: string, who: Person | null) => request(app.getHttpServer()).get(`/api/v1/${path}`).set('Cookie', who?.cookies[0] ?? '');
  const post = (path: string, who: Person, body: object = {}) => request(app.getHttpServer()).post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
  const rule = (body: object, who = admin) => post('admin/support-rules', who, { reason: WHY, ...body });
  const ticket = async (category = 'LISTING') => (await post('my-tickets', member, { category, words: 'My property does not open.' }).expect(201)).body.id as string;
  const row = async (id: string) => (await db.query('SELECT category, priority, status, due_at, created_at, escalated_to FROM tickets WHERE id = $1', [id])).rows[0];
  const demo = async (name: string) => {
    const who = await memberWithSessions(db, secret, { role: 'BROKER', name, status: 'DEMO' });
    const phone = `+919${String(randomInt(0, 1e9)).padStart(9, '0')}`;
    await db.query(`UPDATE users SET city = 'Junagadh', phone_hash = $2, phone_encrypted = $3, demo_ends_at = now() + interval '2 days' WHERE id = $1`, [who.id, keyedHash(secret, 'phone', phone), encryptText(secret, 'phone', phone)]);
    return who;
  };

  beforeAll(async () => {
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000', SUPPORT_PHONE: '+919000000001' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    vi.spyOn(app.get(MessagingService), 'sendTicketAnswer').mockResolvedValue(undefined);
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    admin = await memberWithSessions(db, secret, { role: 'SUPER_ADMIN', name: 'Owner Support' });
    member = await memberWithSessions(db, secret, { role: 'CUSTOMER', name: 'Asks Support' });
  });
  beforeEach(async () => {
    await db.query(`DELETE FROM platform_settings WHERE key LIKE 'support.%'`);
    await db.query('UPDATE sessions SET two_factor_verified_at = now() WHERE user_id = $1', [admin.id]);
  });
  afterAll(async () => {
    await db.query(`DELETE FROM platform_settings WHERE key LIKE 'support.%'`);
    await db.end();
    await app.close();
  });

  it('only Super Admin, with a reason and the authenticator code; nothing strange gets in; each card alone', async () => {
    expect((await get('admin/support-rules', admin).expect(200)).body).toEqual({ ...FIRST, defaults: FIRST });
    const staff = await staffWith(db, secret, ['tickets.work', 'tickets.lead', 'content.help']);
    for (const who of [member, staff]) {
      await get('admin/support-rules', who).expect(403);
      await rule({ staff: { days: 3, late: 0 } }, who).expect(403);
    }
    await post('admin/support-rules', admin, { staff: { days: 3, late: 0 } }).expect(400);
    const bad = [
      { time: { opens: 19, closes: 10, days: [1] } }, { time: { opens: 10, closes: 19, days: [] } }, { time: { opens: 10, closes: 19, days: [7] } }, { time: { opens: 10, closes: 25, days: [1] } },
      { answer: { urgent: 0, normal: 9, closeDays: 7 } }, { answer: { urgent: 2, normal: 9, closeDays: 0 } }, { answer: { urgent: 10, normal: 9, closeDays: 7 } },
      { kinds: { urgent: ['NOTHING'], off: [] } }, { kinds: { urgent: [], off: ['OTHER'] } }, { kinds: { urgent: [], off: ['MEMBER'] } },
      { numbers: { phone: '9000000001', whatsapp: null } }, { numbers: { phone: '+911234567890', whatsapp: null } },
      { staff: { days: 0, late: 0 } }, { staff: { days: 31, late: 0 } }, { staff: { days: 7, late: 100 } }, { staff: { days: 7 } },
    ];
    for (const body of bad) expect((await rule(body)).status, JSON.stringify(body)).toBe(400);
    await db.query(`UPDATE sessions SET two_factor_verified_at = now() - interval '1 hour' WHERE user_id = $1`, [admin.id]);
    expect((await rule({ staff: { days: 3, late: 0 } }).expect(403)).body.code).toBe('TWO_FACTOR_REQUIRED');
    await db.query('UPDATE sessions SET two_factor_verified_at = now() WHERE user_id = $1', [admin.id]);
    await rule({ staff: { days: 3, late: 0 } }).expect(204);
    expect((await get('admin/support-rules', admin)).body).toEqual({ ...FIRST, staff: { days: 3, late: 0 }, defaults: FIRST });
    // Other tests leave lines with a time of their own: this one by its name.
    const log = (await get('admin/audit?limit=100', admin).expect(200)).body.items.find((l: { action: string }) => l.action === 'support.staff.change');
    expect(log).toMatchObject({ action: 'support.staff.change', reason: WHY, facts: [{ what: 'staffDays', role: null, from: '7', to: '3' }] });
  });

  it('members and visitors see the hours, the numbers and the kinds of now; a kind that is off comes in as something else', async () => {
    expect((await get('support/contact', null).expect(200)).body).toEqual({ phone: '+919000000001', whatsapp: '+919000000001', opens: 10, closes: 19, days: [1, 2, 3, 4, 5, 6], answer: { URGENT: 2, NORMAL: 9 }, off: [] });
    await rule({ time: { opens: 8, closes: 22, days: [0, 1, 2, 3, 4, 5, 6] }, kinds: { urgent: ['LOGIN', 'PAYMENT'], off: ['DEMO'] }, numbers: { phone: null, whatsapp: '+919000000002' } }).expect(204);
    expect((await get('support/contact', null)).body).toEqual({ phone: null, whatsapp: '+919000000002', opens: 8, closes: 22, days: [0, 1, 2, 3, 4, 5, 6], answer: { URGENT: 2, NORMAL: 9 }, off: ['DEMO'] });
    expect(await row(await ticket('DEMO'))).toMatchObject({ category: 'OTHER', priority: 'NORMAL' });
    expect(await row(await ticket('PAYMENT'))).toMatchObject({ category: 'PAYMENT', priority: 'URGENT' });
  });

  it('a new ticket is promised the time of now, an old one keeps what it was promised', async () => {
    const old = await row(await ticket());
    const time = { opens: 0, closes: 24, days: [0, 1, 2, 3, 4, 5, 6] };
    await rule({ time, answer: { urgent: 1, normal: 3, closeDays: 2 } }).expect(204);
    const id = await ticket();
    const now = await row(id);
    expect(Math.abs(now.due_at.getTime() - supportDue(now.created_at, 3, time).getTime())).toBeLessThan(5_000);
    expect(Math.abs(now.due_at.getTime() - now.created_at.getTime() - 3 * 3_600_000)).toBeLessThan(5_000);
    expect(old.due_at).toEqual((await row((await db.query('SELECT id FROM tickets WHERE created_at = $1', [old.created_at])).rows[0].id)).due_at);
    // Waits for the member: closed after 2 days now, not 7.
    await post(`tickets/${id}/answer`, admin, { words: 'Please try again.', after: 'WAITING' });
    const full = (await get(`tickets/${id}`, admin).expect(200)).body;
    expect(Math.round((Date.parse(full.closesAt) - Date.now()) / DAY)).toBe(2);
    await db.query(`UPDATE tickets SET waits_since = now() - interval '3 days' WHERE id = $1`, [id]);
    await app.get(TicketCloserService).closeDue();
    expect((await row(id)).status).toBe('CLOSED');
  });

  it('a late ticket goes up to Super Admin by itself, once, only when he wants that; one that was answered never', async () => {
    const [late, answered, soon] = [await ticket(), await ticket(), await ticket()];
    for (const id of [late, answered]) await db.query(`UPDATE tickets SET due_at = now() - interval '5 hours' WHERE id = $1`, [id]);
    await db.query('UPDATE tickets SET answered_at = now() WHERE id = $1', [answered]);
    const closer = app.get(TicketCloserService);
    await closer.sendUpLate();
    expect((await row(late)).escalated_to).toBeNull();
    // So many hours of SUPPORT: the clock stands still while nobody is there.
    const today = new Date(Date.now() + 5.5 * 3_600_000).getUTCDay();
    await rule({ time: { opens: 0, closes: 24, days: [(today + 3) % 7] }, staff: { days: 7, late: 4 } }).expect(204);
    await closer.sendUpLate();
    expect((await row(late)).escalated_to).toBeNull();
    await rule({ time: { opens: 0, closes: 24, days: [0, 1, 2, 3, 4, 5, 6] } }).expect(204);
    await Promise.all([closer.sendUpLate(), closer.sendUpLate()]);
    expect((await row(late)).escalated_to).toBe('ADMIN');
    for (const id of [answered, soon]) expect((await row(id)).escalated_to).toBeNull();
    const said = (await db.query(`SELECT side, detail, internal FROM ticket_messages WHERE ticket_id = $1 AND event = 'SENT_ON'`, [late])).rows;
    expect(said).toEqual([{ side: 'SYSTEM', detail: 'ADMIN', internal: true }]);
    expect((await db.query(`SELECT 1 FROM news WHERE user_id = $1 AND kind = 'WORK.TICKET_UP' AND link = $2`, [admin.id, `/app/tickets/${late}`])).rowCount).toBe(1);
    // The member does not hear of it.
    expect(JSON.stringify((await get(`my-tickets/${late}`, member).expect(200)).body)).not.toContain('SENT_ON');
  });

  it('staff give as many free days as Super Admin says, and the database keeps to it', async () => {
    const staff = await staffWith(db, secret, ['members.view', 'members.demo', 'members.suspend']);
    const [a, b] = [await demo('Demo One'), await demo('Demo Two')];
    const days = (who: Person, n: number) => post(`care/members/${who.id}/free-days`, staff, { days: n, reason: 'Was ill for a week' });
    expect((await get('auth/session', staff)).body.member.staffDays).toBeUndefined();
    expect((await days(a, 8)).status).toBe(409);
    await rule({ staff: { days: 10, late: 0 } }).expect(204);
    expect((await get('auth/session', staff)).body.member.staffDays).toBe(10);
    await days(a, 11).expect(409);
    await days(a, 10).expect(204);
    await rule({ staff: { days: 3, late: 0 } }).expect(204);
    await days(b, 4).expect(409);
    await days(b, 3).expect(204);
    // Members never learn it.
    expect((await get('auth/session', a)).body.member.staffDays).toBeUndefined();
  });
});
