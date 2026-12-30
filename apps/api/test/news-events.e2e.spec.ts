import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { timeId } from '../src/common/crypto.js';
import { DatabaseService } from '../src/database/database.service.js';
import { NEWS_TEXTS } from '../src/news/news-texts.js';
import { NewsSenderService } from '../src/news/news-sender.service.js';
import { memberWithSessions } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
type Row = Record<string, unknown>;
const FLAT = '01992000-0000-7000-8000-000000000101';
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const inHours = (n: number) => new Date(Date.now() + n * HOUR);

// Who hears of what (V4-11 "Events"), what the clock brings, and Super Admin's switch per kind (Phase 10.2).
describe('News of every role (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let admin: Person;
  let sender: NewsSenderService;
  const city = randomUUID();
  const roles: string[] = [];

  const call = (method: 'get' | 'post', path: string, who: Person, body: object = {}) => request(app.getHttpServer())[method](`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(method === 'get' ? undefined : body);
  const member = (role = 'BROKER', more: object = {}) => memberWithSessions(db, secret, { role, ...more });
  const put = async (table: string, row: Row): Promise<string> => {
    const full: Row = { id: timeId(), ...row };
    await db.query(`INSERT INTO ${table} (${Object.keys(full).join(', ')}) VALUES (${Object.keys(full).map((_, i) => `$${i + 1}`).join(', ')})`, Object.values(full));
    return full.id as string;
  };
  const set = (table: string, id: string, row: Row) => db.query(`UPDATE ${table} SET ${Object.keys(row).map((k, i) => `${k} = $${i + 2}`).join(', ')} WHERE id = $1`, [id, ...Object.values(row)]);
  /** In one transaction as this person, or without the guards of these tables (a state that only many steps reach). */
  const as = async (who: Person | null, role: string, work: () => Promise<unknown>, open: string[] = []) => {
    await db.query('BEGIN');
    for (const t of open) await db.query(`ALTER TABLE ${t} DISABLE TRIGGER ${t}_guard`);
    await db.query(`SELECT set_config('app.user_id', $1, true), set_config('app.role', $2, true)`, [who?.id ?? '', role]);
    await work();
    for (const t of open) await db.query(`ALTER TABLE ${t} ENABLE TRIGGER ${t}_guard`);
    await db.query('COMMIT');
  };
  const staff = async (rights: string[]) => {
    const who = await member('STAFF');
    const role = await put('staff_roles', { name: `Role ${randomUUID().slice(0, 8)}`, scope: 'ALL', rights, updated_at: new Date() });
    roles.push(role);
    await db.query('UPDATE users SET staff_role_id = $2 WHERE id = $1', [who.id, role]);
    return who;
  };
  /** In the order they were written: an id is only as exact as a millisecond. */
  const news = async (who: Person) => (await db.query('SELECT kind, link, number FROM news WHERE user_id = $1 ORDER BY xmin::text::bigint, ctid', [who.id])).rows as { kind: string; link: string; number: number | null }[];
  const kinds = async (who: Person) => (await news(who)).map((n) => n.kind);
  const listing = (owner: Person, more: Row = {}) =>
    put('listings', { owner_id: owner.id, purpose: 'SELL', status: 'LIVE', type_id: FLAT, city_id: city, area_text: 'Zanzarda Road', size: 1000, unit: 'SQFT', price: 4_500_000, bhk: 3, sent_at: new Date(), approved_at: inHours(-48), live_until: inHours(50 * 24), confirmed_at: new Date(), updated_at: new Date(), ...more });
  const agreement = (from: Person, to: Person, listingId: string, more: Row = {}) =>
    put('agreements', { kind: 'OWNER_BROKER', listing_id: listingId, from_id: from.id, to_id: to.id, turn_id: to.id, answer_by: inHours(72), ...more });
  const event = (id: string, what: string, by: Person | null, more: Row = {}) => put('agreement_events', { agreement_id: id, no: 1, by_id: by?.id ?? null, what, at: new Date(), terms_at: new Date(), money_at: new Date(), line: 'Aangan only keeps the record.', ...more });
  const project = async (role = 'BUILDER') => {
    const owner = await member(role);
    const company = await put('companies', { owner_id: owner.id, name: 'Gir Homes', updated_at: new Date() });
    const id = await put('projects', { company_id: company, name: 'Gir Greens', kinds: '{FLAT}', updated_at: new Date(), ...(role === 'DEVELOPER' && { type: 'TOWNSHIP' }) });
    const mate = async (as: 'MANAGER' | 'SALES') => {
      const who = await member('BUILDER');
      await put('company_members', { company_id: company, user_id: who.id, role: as, name: 'Raju', email_hash: randomUUID(), email_encrypted: 'x', joined_at: new Date(), updated_at: new Date() });
      return who;
    };
    return { owner, company, id, mate };
  };
  const up = (id: string) => as(null, 'SUPER_ADMIN', () => set('projects', id, { status: 'LIVE', approved_at: new Date() }));
  const clock = () => sender.askClock();

  beforeAll(async () => {
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    sender = app.get(NewsSenderService);
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    admin = await member('SUPER_ADMIN');
    await db.query(`INSERT INTO list_entries (id, kind, name_en, updated_at) VALUES ($1, 'CITY', $2, now())`, [city, `Tellpur ${city.slice(0, 6)}`]);
  });
  beforeEach(() => db.query('DELETE FROM news WHERE user_id = $1', [admin.id]));
  afterAll(async () => {
    await db.query(`DELETE FROM platform_settings WHERE key = 'news.off'`);
    await db.query('UPDATE users SET staff_role_id = NULL WHERE staff_role_id = ANY ($1::uuid[])', [roles]);
    await db.query('DELETE FROM staff_roles WHERE id = ANY ($1::uuid[])', [roles]);
    await db.query('DELETE FROM agreements WHERE listing_id IN (SELECT id FROM listings WHERE city_id = $1)', [city]).catch(() => undefined);
    await db.end();
    await app.close();
  });

  it('agreement: the other side hears of every step, with its number; who did it hears nothing; taken by the system both', async () => {
    const [owner, broker] = [await member('CUSTOMER'), await member()];
    const id = await agreement(owner, broker, await listing(owner));
    const { rows } = await db.query('SELECT number FROM agreements WHERE id = $1', [id]);
    const line = (kind: string) => ({ kind, link: `/app/agreements/${id}`, number: rows[0].number });
    await event(id, 'SENT', owner);
    expect(await news(broker)).toEqual([line('AGREEMENT.NEW')]);
    await event(id, 'COUNTER', broker, { no: 2 });
    await event(id, 'ACCEPTED', owner, { no: 2 });
    await event(id, 'DEAL_DONE', broker);
    await event(id, 'FEE_PAID', broker);
    await event(id, 'ENDED', null);
    // Accepted in the same moment as it came: only that.
    expect(await kinds(broker)).toEqual(['AGREEMENT.ACCEPTED', 'AGREEMENT.ENDED']);
    expect(await kinds(owner)).toEqual(['AGREEMENT.COUNTER', 'AGREEMENT.DEAL', 'AGREEMENT.FEE', 'AGREEMENT.ENDED']);
    // Over is over: told once, whatever comes after it.
    await event(id, 'EXPIRED', null);
    expect(await kinds(broker)).toHaveLength(2);
    // The test agreements of "Switch panel" are made with a past.
    const other = await agreement(owner, broker, await listing(owner));
    await event(other, 'REJECTED', broker, { at: inHours(-30) });
    expect(await kinds(owner)).toHaveLength(4);
    await event(other, 'REJECTED', broker);
    expect((await kinds(owner)).at(-1)).toBe('AGREEMENT.REFUSED');
  });

  it('a visit: asked, fixed, off; both sides hear what the other one did. A builder and a developer get their own page of it', async () => {
    const [owner, buyer] = [await member(), await member('CUSTOMER')];
    const id = await put('enquiries', { listing_id: await listing(owner), from_id: buyer.id, to_id: owner.id });
    await as(buyer, 'CUSTOMER', () => set('enquiries', id, { visit_at: inHours(30), visit_state: 'ASKED', visit_by: 'FROM' }));
    await as(owner, 'BROKER', () => set('enquiries', id, { visit_state: 'AGREED' }));
    await as(buyer, 'CUSTOMER', () => set('enquiries', id, { visit_state: 'OFF' }));
    expect(await news(owner)).toEqual(['ENQUIRY.NEW', 'ENQUIRY.VISIT_ASKED', 'ENQUIRY.VISIT_OFF'].map((kind) => ({ kind, link: `/app/enquiries/${id}`, number: null })));
    expect(await kinds(buyer)).toEqual(['ENQUIRY.VISIT_FIXED']);
    const land = await member('DEVELOPER');
    const asked = await put('enquiries', { listing_id: await listing(land), from_id: buyer.id, to_id: land.id });
    expect(await news(land)).toMatchObject([{ kind: 'ENQUIRY.NEW', link: `/app/enquiries/land/${asked}` }]);
  });

  it('a customer of a project: owner and managers, never a salesperson; given to one: only he, and then his visits too', async () => {
    const { owner, id, mate } = await project();
    await up(id);
    const [manager, kiran, raju, buyer] = [await mate('MANAGER'), await mate('SALES'), await mate('SALES'), await member('CUSTOMER')];
    const enquiry = await put('enquiries', { project_id: id, from_id: buyer.id, to_id: owner.id });
    const page = `/app/enquiries/${enquiry}`;
    expect(await kinds(owner)).toEqual(['ENQUIRY.NEW']);
    expect(await news(manager)).toEqual([{ kind: 'ENQUIRY.NEW', link: page, number: null }]);
    expect([await kinds(kiran), await kinds(raju)]).toEqual([[], []]);
    await as(manager, 'BUILDER', () => set('project_leads', enquiry, { assigned_to: kiran.id }));
    await as(buyer, 'CUSTOMER', () => set('enquiries', enquiry, { visit_at: inHours(1), visit_state: 'ASKED', visit_by: 'FROM' }));
    expect(await news(kiran)).toEqual([{ kind: 'ENQUIRY.GIVEN', link: page, number: null }, { kind: 'ENQUIRY.VISIT_ASKED', link: page, number: null }]);
    expect(await kinds(owner)).toHaveLength(1);
    await as(kiran, 'BUILDER', () => set('enquiries', enquiry, { visit_state: 'AGREED' }));
    await clock();
    await clock();
    expect((await kinds(kiran)).slice(2)).toEqual(['REMINDER.VISIT']);
    expect(await kinds(buyer)).toEqual(['ENQUIRY.VISIT_FIXED', 'REMINDER.VISIT']);
  });

  it('a project: Super Admin hears that it waits, its owner what was decided', async () => {
    const { owner, id } = await project();
    await set('projects', id, { status: 'WAITING', sent_at: new Date() });
    expect(await news(admin)).toEqual([{ kind: 'WORK.PROJECT', link: '/app/projects?show=WAITING', number: null }]);
    await up(id);
    expect(await news(owner)).toEqual([{ kind: 'LISTING.PROJECT_LIVE', link: `/app/projects/${id}`, number: null }]);
    const other = await project();
    await set('projects', other.id, { status: 'WAITING' });
    await as(null, 'SUPER_ADMIN', () => set('projects', other.id, { status: 'REJECTED', reject_reason: 'The plan is missing' }));
    expect(await kinds(other.owner)).toEqual(['LISTING.PROJECT_REFUSED']);
  });

  it('an investor asks a developer; papers under lock: developer, then Aangan, then who asked', async () => {
    const { owner, company, id } = await project('DEVELOPER');
    const [investor, second, checker] = [await member('CUSTOMER'), await member('CUSTOMER'), await staff(['verify.documents'])];
    let ask = '';
    await as(investor, 'CUSTOMER', async () => (ask = await put('partner_asks', { kind: 'LAND', company_id: company, from_id: investor.id, details_encrypted: 'x' })), ['partner_asks']);
    expect(await news(owner)).toEqual([{ kind: 'ENQUIRY.PARTNER', link: `/app/enquiries/partner/${ask}`, number: null }]);
    const door = async (who: Person) => {
      let made = '';
      await as(who, 'CUSTOMER', async () => (made = await put('locker_doors', { project_id: id, user_id: who.id })), ['locker_doors']);
      await as(owner, 'DEVELOPER', () => set('locker_doors', made, { state: 'AGREED', agreed_at: new Date() }), ['locker_doors']);
      return made;
    };
    const one = await door(investor);
    expect((await news(owner)).at(-1)).toMatchObject({ kind: 'ENQUIRY.PAPERS', link: `/app/projects/${id}/locker` });
    expect(await news(checker)).toEqual([{ kind: 'WORK.PAPERS', link: '/app/locker', number: null }]);
    expect(await news(admin)).toEqual([{ kind: 'WORK.PAPERS', link: `/app/settings/locker?open=${one}`, number: null }]);
    await as(admin, 'SUPER_ADMIN', () => set('locker_doors', one, { state: 'OPEN', agreed_at: new Date(), opened_at: new Date(), ends_at: inHours(200) }), ['locker_doors']);
    await as(admin, 'SUPER_ADMIN', () => set('locker_doors', one, { state: 'CLOSED' }), ['locker_doors']);
    expect(await kinds(investor)).toEqual(['ENQUIRY.PAPERS_OPEN']);
    const no = await door(second);
    await as(admin, 'SUPER_ADMIN', () => set('locker_doors', no, { state: 'REFUSED' }), ['locker_doors']);
    expect(await kinds(second)).toEqual(['ENQUIRY.PAPERS_REFUSED']);
  });

  it('new members, approval, demo: Super Admin hears of the real ones only, the member that his account is open', async () => {
    const base = (status: string, more: Row = {}) => {
      const id = randomUUID();
      const row: Row = { role: 'BROKER', status, email: `n-${id}@example.com`, email_normalized: `n-${id}@example.com`, full_name: 'New One', updated_at: new Date(), ...more };
      return put('users', { id, ...row });
    };
    const [waits, joined] = [await base('PENDING'), await base('ACTIVE', { role: 'CUSTOMER' })];
    await base('ACTIVE', { created_at: inHours(-30) });
    await base('ACTIVE', { role: 'STAFF' });
    await base('ACTIVE', { is_test: true, email: `n-${randomUUID()}@test.aangan.invalid` });
    expect(await news(admin)).toEqual([{ kind: 'WORK.APPROVE', link: '/app/approvals', number: null }, { kind: 'WORK.MEMBER', link: `/app/members/${joined}`, number: null }]);
    const of = (id: string) => ({ id }) as Person;
    await set('users', waits, { status: 'DEMO', demo_ends_at: inHours(200) });
    await set('users', waits, { status: 'ACTIVE' });
    expect(await kinds(of(waits))).toEqual(['ACCOUNT.DEMO_ON', 'ACCOUNT.ACTIVE']);
    // Opened again after a block: he was logged out, no news of that kind.
    await set('users', waits, { status: 'BLOCKED' });
    await set('users', waits, { status: 'ACTIVE' });
    expect(await kinds(of(waits))).toHaveLength(2);
  });

  it('phone number, RERA, shop, delete request: the team with the right for it, and then the answer to the member', async () => {
    const [phones, reras, nobody] = [await staff(['members.phone']), await staff(['verify.rera']), await staff(['content.help'])];
    const [broker, builder, vendor] = [await member(), await member('BUILDER'), await member('VENDOR')];
    const change = await put('phone_changes', { user_id: broker.id, old_phone_encrypted: 'x', new_phone_hash: randomUUID(), new_phone_encrypted: 'x' });
    const rera = await put('rera_numbers', { user_id: builder.id, number: 'PR/GJ/JUNAGADH/1234' });
    await put('vendor_shops', { user_id: vendor.id, name: 'Soni Interiors', address: 'Station Road', updated_at: new Date() });
    const shop = await put('rera_numbers', { user_id: vendor.id, number: 'Soni Interiors, Station Road', kind: 'SHOP' });
    await put('account_requests', { user_id: broker.id, kind: 'ACCOUNT_DELETE' });
    await put('account_requests', { user_id: vendor.id, kind: 'DATA_EXPORT' });
    expect(await news(phones)).toEqual([{ kind: 'WORK.PHONE', link: '/app/settings/phones', number: null }]);
    expect(await kinds(reras)).toEqual(['WORK.RERA']);
    expect(await kinds(nobody)).toEqual([]);
    expect(await news(admin)).toMatchObject([{ kind: 'WORK.PHONE', link: `/app/settings/phones?open=${change}` }, { kind: 'WORK.RERA' }, { kind: 'WORK.SHOP' }, { kind: 'WORK.DELETE', link: `/app/members/${broker.id}` }]);
    await set('phone_changes', change, { status: 'APPROVED', decided_at: new Date() });
    await set('rera_numbers', rera, { status: 'VERIFIED', decided_at: new Date() });
    await set('rera_numbers', shop, { status: 'REFUSED', decided_at: new Date(), reason: 'The paper is of another shop' });
    expect(await news(broker)).toEqual([{ kind: 'ACCOUNT.PHONE', link: '/app/account', number: null }]);
    expect(await news(builder)).toEqual([{ kind: 'ACCOUNT.BADGE', link: '/app/company', number: null }]);
    expect(await news(vendor)).toEqual([{ kind: 'ACCOUNT.BADGE_REFUSED', link: '/app/shop', number: null }]);
  });

  it('a property that waits: staff who may approve, and Super Admin; ten at once are one line', async () => {
    const [checker, owner] = [await staff(['listings.approve']), await member()];
    for (let i = 0; i < 3; i++) await set('listings', await listing(owner, { status: 'DRAFT' }), { status: 'WAITING' });
    expect(await news(checker)).toEqual([{ kind: 'WORK.LISTING', link: '/app/listings?show=WAITING', number: null }]);
    expect(await kinds(admin)).toEqual(['WORK.LISTING']);
  });

  it('tickets: without staff Super Admin hears of a new one, else the staff; given, written again, sent on, soon late and late', async () => {
    const who = await member();
    const ticket = (more: Row = {}) => put('tickets', { user_id: who.id, category: 'OTHER', due_at: inHours(8), ...more });
    const others = (await db.query(`SELECT count(*)::int AS n FROM users u JOIN staff_roles r ON r.id = u.staff_role_id WHERE u.status = 'ACTIVE' AND NOT u.is_test AND 'tickets.work' = ANY (r.rights)`)).rows[0].n as number;
    if (others === 0) {
      await ticket();
      expect(await kinds(admin)).toEqual(['WORK.TICKET']);
      await db.query('DELETE FROM news WHERE user_id = $1', [admin.id]);
    }
    const [kiran, lead] = [await staff(['tickets.work']), await staff(['tickets.work', 'tickets.lead'])];
    const id = await ticket();
    const { number } = (await db.query('SELECT number FROM tickets WHERE id = $1', [id])).rows[0] as { number: number };
    const page = { link: `/app/tickets/${id}`, number };
    expect(await news(kiran)).toEqual([{ kind: 'WORK.TICKET', ...page }]);
    expect(await kinds(admin)).toEqual([]);
    await set('tickets', id, { assigned_to: kiran.id });
    await put('ticket_messages', { ticket_id: id, side: 'MEMBER', words_encrypted: 'x' });
    await set('tickets', id, { escalated_to: 'ADMIN', escalated_at: new Date() });
    expect((await kinds(kiran)).slice(1)).toEqual(['WORK.TICKET_GIVEN', 'WORK.TICKET_MORE']);
    expect(await news(lead)).toEqual([{ kind: 'WORK.TICKET', ...page }, { kind: 'WORK.TICKET_UP', ...page }]);
    expect(await news(admin)).toEqual([{ kind: 'WORK.TICKET_UP', ...page }]);
    const late = await ticket({ created_at: inHours(-9), due_at: inHours(0.5), assigned_to: kiran.id });
    await clock();
    expect((await news(kiran)).at(-1)).toMatchObject({ kind: 'WORK.TICKET_SOON', link: `/app/tickets/${late}` });
    await set('tickets', late, { due_at: inHours(-0.5) });
    await clock();
    await clock();
    expect((await kinds(kiran)).slice(-2)).toEqual(['WORK.TICKET_SOON', 'WORK.TICKET_LATE']);
    expect((await kinds(lead)).at(-1)).toBe('WORK.TICKET_LATE');
    expect((await kinds(admin)).at(-1)).toBe('WORK.TICKET_LATE');
    // A test account of "Switch panel": never to the real team.
    const { rows } = await db.query(`SELECT id FROM users WHERE is_test AND role = 'BROKER' LIMIT 1`);
    const before = [(await kinds(kiran)).length, (await kinds(admin)).length];
    await put('tickets', { user_id: rows[0].id, category: 'OTHER', due_at: inHours(8) });
    expect([(await kinds(kiran)).length, (await kinds(admin)).length]).toEqual(before);
    // Answered in time: no word of it.
    const fine = await ticket({ created_at: inHours(-9), due_at: inHours(0.5), answered_at: new Date(), assigned_to: kiran.id });
    await clock();
    expect((await news(kiran)).some((n) => n.link.endsWith(fine))).toBe(false);
  });

  it('complaints: staff with that right and Super Admin; the ticket it came with is not told twice; a warning says that it is one', async () => {
    const [kiran, from, about] = [await staff(['tickets.work', 'complaints.work']), await member('CUSTOMER'), await member()];
    const ticket = await put('tickets', { user_id: from.id, category: 'MEMBER', due_at: inHours(8) });
    let id = '';
    await as(null, 'SUPER_ADMIN', async () => (id = await put('complaints', { kind: 'BEHAVIOUR', from_id: from.id, about_id: about.id, ticket_id: ticket })));
    expect(await news(kiran)).toEqual([{ kind: 'WORK.COMPLAINT', link: `/app/complaints/${id}`, number: null }]);
    expect(await kinds(admin)).toEqual(['WORK.COMPLAINT']);
    await set('complaints', id, { sent_on_at: new Date() });
    expect(await kinds(admin)).toEqual(['WORK.COMPLAINT', 'WORK.COMPLAINT_UP']);
    // Who is meant never hears that somebody complained; a warning reaches him as what it is.
    expect(await kinds(about)).toEqual([]);
    const warning = await put('tickets', { user_id: about.id, category: 'WARNING', source: 'AANGAN', status: 'WAITING', due_at: inHours(8) });
    await put('ticket_messages', { ticket_id: warning, side: 'STAFF', words_encrypted: 'x' });
    expect(await news(about)).toEqual([{ kind: 'ACCOUNT.WARNING', link: `/app/my-tickets/${warning}`, number: null }]);
  });

  it('a second broker brings the same customer: the first one hears that he keeps him, once a day', async () => {
    const [first, second] = [await member(), await member()];
    const customer = await put('broker_customers', { broker_id: first.id, name_encrypted: 'x', purpose: 'SELL', updated_at: new Date() });
    const claim = randomUUID();
    for (let i = 0; i < 2; i++) await as(second, 'BROKER', () => db.query('SELECT news_of_claim($1, $2, $3)', [first.id, customer, claim]));
    expect(await news(first)).toEqual([{ kind: 'ENQUIRY.SAME_CUSTOMER', link: `/app/customers/${customer}`, number: null }]);
    expect(await kinds(second)).toEqual([]);
  });

  describe('the clock', () => {
    /** The database has its own clock: 11 in the morning in India, whatever the hour of this test. */
    const byDay = async (work: () => Promise<void>) => {
      const { prosrc } = (await db.query(`SELECT prosrc FROM pg_proc WHERE proname = 'app_news_due'`)).rows[0] as { prosrc: string };
      const define = (body: string) => db.query(`CREATE OR REPLACE FUNCTION app_news_due() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$${body}$fn$`);
      expect(prosrc).toContain('BETWEEN 9 AND 20');
      await define(prosrc.replace('BETWEEN 9 AND 20', 'BETWEEN 0 AND 23'));
      try {
        await work();
      } finally {
        await define(prosrc);
      }
    };

    it('the demo: two days, one day, over; each once, and a longer demo starts anew', () =>
      byDay(async () => {
        const who = await member('BROKER', { status: 'DEMO' });
        const ends = (at: Date) => set('users', who.id, { demo_ends_at: at, demo_started_at: inHours(-100) });
        for (const at of [30, 40]) {
          await ends(inHours(at));
          await clock();
          await clock();
        }
        expect(await news(who)).toEqual([{ kind: 'ACCOUNT.DEMO_TWO', link: '/app/plan', number: null }]);
        await db.query('UPDATE news SET read_at = now() WHERE user_id = $1', [who.id]);
        const last = inHours(20);
        await ends(last);
        await clock();
        await ends(inHours(-1));
        await clock();
        expect((await kinds(who)).slice(-2)).toEqual(['ACCOUNT.DEMO_ONE', 'ACCOUNT.DEMO_OVER']);
        await ends(inHours(-60));
        await clock();
        expect(await kinds(who)).toHaveLength(3);
      }));

    it('a property: still available, hidden, ends soon, over; the days are those of listing-life.ts', () =>
      byDay(async () => {
        const { hiddenFrom, liveUntil } = await import('../src/listings/listing-life.js');
        const start = new Date('2026-01-01T00:00:00Z');
        expect([(hiddenFrom(start).getTime() - start.getTime()) / DAY, (liveUntil(start).getTime() - start.getTime()) / DAY]).toEqual([18, 60]);
        const owner = await member();
        const at = (days: number) => ({ confirmed_at: inHours(-24 * days - 1) });
        await listing(owner, at(14.9));
        const [ask, hidden, ends, over] = [await listing(owner, at(15)), await listing(owner, at(18)), await listing(owner, { live_until: inHours(6 * 24) }), await listing(owner, { live_until: inHours(-2) })];
        await listing(owner, { live_until: inHours(8 * 24) });
        await listing(owner, { ...at(16), held_at: new Date(), held_reason: 'x' });
        await clock();
        await clock();
        expect((await news(owner)).sort((a, b) => (a.kind < b.kind ? -1 : 1))).toEqual(
          [['LISTING.ASK', ask], ['LISTING.ENDS', ends], ['LISTING.HIDDEN', hidden], ['LISTING.OVER', over]].map(([kind, id]) => ({ kind, link: `/app/listings/${id}`, number: null })),
        );
      }));

    it('agreements: the last day, no answer, ends within a week, ended', () =>
      byDay(async () => {
        const [owner, broker] = [await member('CUSTOMER'), await member()];
        const place = await listing(owner);
        const made: string[] = [];
        const open = (row: Row) => as(null, 'SUPER_ADMIN', async () => void made.push(await agreement(owner, broker, place, { number: 90_000 + made.length, status: 'PENDING', updated_at: inHours(-20), ...row })), ['agreements']);
        const active = { status: 'ACTIVE', turn_id: null, answer_by: null, agreed_no: 1, accepted_at: inHours(-400) };
        // One property has one open agreement with one broker, so one after the other.
        for (const row of [{ answer_by: inHours(5) }, { answer_by: inHours(-5) }, { ...active, valid_until: inHours(100) }, { ...active, valid_until: inHours(-5) }]) {
          await open(row);
          await clock();
          await clock();
          await as(null, 'SUPER_ADMIN', () => set('agreements', made.at(-1)!, { status: 'ENDED', turn_id: null, answer_by: null }), ['agreements']);
        }
        const page = (i: number) => ({ link: `/app/agreements/${made[i]}`, number: 90_000 + i });
        expect(await news(broker)).toEqual([{ kind: 'AGREEMENT.LAST_DAY', ...page(0) }, { kind: 'AGREEMENT.EXPIRED', ...page(1) }, { kind: 'AGREEMENT.ENDS_SOON', ...page(2) }, { kind: 'AGREEMENT.ENDED', ...page(3) }]);
        expect(await kinds(owner)).toEqual(['AGREEMENT.EXPIRED', 'AGREEMENT.ENDS_SOON', 'AGREEMENT.ENDED']);
      }));

    it('reminders of a broker at their hour, of the team in the morning; only the last promise to call counts', () =>
      byDay(async () => {
        const broker = await member();
        const customer = await put('broker_customers', { broker_id: broker.id, name_encrypted: 'x', purpose: 'SELL', call_at: inHours(-0.1), updated_at: new Date() });
        await put('broker_customers', { broker_id: broker.id, name_encrypted: 'x', purpose: 'SELL', call_at: inHours(1), updated_at: new Date() });
        await put('broker_notes', { broker_id: broker.id, text_encrypted: 'x', remind_at: inHours(-0.1), updated_at: new Date() });
        await put('broker_visits', { broker_id: broker.id, customer_id: customer, place_encrypted: 'x', at: inHours(1.5) });
        await clock();
        await clock();
        expect((await news(broker)).sort((a, b) => (a.kind < b.kind ? -1 : 1))).toEqual([{ kind: 'REMINDER.CALL', link: '/app/customers?due=1', number: null }, { kind: 'REMINDER.NOTE', link: '/app/diary', number: null }, { kind: 'REMINDER.VISIT', link: `/app/customers/${customer}`, number: null }]);
        const [kiran, raju] = [await staff(['outreach.work']), await staff(['outreach.work'])];
        const talk = (by: Person, on: string | null) => put('member_talks', { user_id: broker.id, by_id: by.id, kind: 'CALL', result: 'LATER', again_on: on });
        const today = new Date(Date.now() + 5.5 * HOUR).toISOString().slice(0, 10);
        await talk(raju, today);
        await talk(kiran, today);
        await clock();
        await clock();
        expect(await news(kiran)).toEqual([{ kind: 'WORK.CALL', link: '/app/follow-up', number: null }]);
        expect(await kinds(raju)).toEqual([]);
      }));

    it('only the queue may ask it, and at night it is silent about everything that can wait', async () => {
      const who = await member();
      await expect(app.get(DatabaseService).run({ kind: 'member', userId: who.id, role: 'BROKER' }, (tx) => tx.$executeRaw`SELECT app_news_due()`)).rejects.toThrow(/only the queue/);
      const { prosrc } = (await db.query(`SELECT prosrc FROM pg_proc WHERE proname = 'app_news_due'`)).rows[0] as { prosrc: string };
      const night = prosrc.indexOf('IF NOT by_day THEN RETURN');
      for (const kind of ['ACCOUNT.DEMO_TWO', 'AGREEMENT.LAST_DAY', 'LISTING.ASK', 'LISTING.OVER', 'WORK.CALL']) expect(prosrc.indexOf(kind), kind).toBeGreaterThan(night);
    });
  });

  it('Super Admin switches a kind off for everybody: reason, fresh code, change log, and back', async () => {
    const [who, broker] = [await member(), await member()];
    const view = async (locale = 'en') => (await call('get', `admin/news?locale=${locale}`, admin).expect(200)).body as { kinds: { kind: string; group: string; title: string; text: string }[]; off: string[]; defaults: string[] };
    const first = await view();
    expect(first.off).toEqual([]);
    expect(first.defaults).toEqual([]);
    expect(first.kinds.map((k) => k.kind)).toEqual(Object.keys(NEWS_TEXTS));
    expect(first.kinds.find((k) => k.kind === 'WORK.TICKET')).toEqual({ kind: 'WORK.TICKET', group: 'WORK', title: 'A new ticket', text: 'Ticket waits for an answer.' });
    expect((await view('gu')).kinds.find((k) => k.kind === 'WORK.TICKET')?.title).toBe('નવી ટિકિટ');

    const off = ['LISTING.PROJECT_LIVE', 'ACCOUNT.BADGE'];
    await db.query(`UPDATE sessions SET two_factor_verified_at = now() - interval '6 minutes' WHERE user_id = $1`, [admin.id]);
    expect((await call('post', 'admin/news', admin, { off, reason: 'Too many messages' }).expect(403)).body.code).toBe('TWO_FACTOR_REQUIRED');
    await db.query(`UPDATE sessions SET two_factor_verified_at = now() WHERE user_id = $1`, [admin.id]);
    for (const bad of [{ off }, { off: ['SOME.THING'], reason: 'Too many messages' }, { off: 'ACCOUNT.BADGE', reason: 'Too many messages' }]) await call('post', 'admin/news', admin, bad).expect(400);
    for (const he of [who, await staff(['content.help'])]) {
      await call('get', 'admin/news?locale=en', he).expect(403);
      await call('post', 'admin/news', he, { off, reason: 'Too many messages' }).expect(403);
    }
    await call('post', 'admin/news', admin, { off, reason: 'Too many messages' }).expect(204);
    expect((await view()).off.sort()).toEqual([...off].sort());
    const badge = async (he: Person) => set('rera_numbers', await put('rera_numbers', { user_id: he.id, number: `R-${he.id}` }), { status: 'VERIFIED' });
    await badge(who);
    expect(await kinds(who)).toEqual([]);
    const row = (await call('get', 'admin/audit?group=settings', admin).expect(200)).body.items[0];
    expect(row).toMatchObject({ action: 'news.kinds.change', reason: 'Too many messages', facts: [{ what: 'newsOff', to: 'You have the verified badge' }, { what: 'newsOff', to: 'Your project is live' }] });
    await call('post', 'admin/news', admin, { off: [], reason: 'As it was before' }).expect(204);
    expect((await call('get', 'admin/audit?group=settings', admin).expect(200)).body.items[0].facts.map((f: { what: string }) => f.what)).toEqual(['newsOn', 'newsOn']);
    await badge(broker);
    expect(await kinds(broker)).toEqual(['ACCOUNT.BADGE']);
  });
});
