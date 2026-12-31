import 'reflect-metadata';
import { randomInt, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import type { StaffRight } from '@aangan/validation';
import pg from 'pg';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { encryptText, keyedHash } from '../src/common/crypto.js';
import { DatabaseService, type DbActor } from '../src/database/database.service.js';
import { FAKE_STORAGE_KEY, FakeStorage } from './fake-storage.js';
import { memberWithSessions, staffWith } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
const DAY = 86_400_000;
const CITY = randomUUID();
const AREA = randomUUID();
const FLAT = '01992000-0000-7000-8000-000000000101';
const WHY = 'He asked for it on the phone';

describe('Staff and the properties of members (P7 Listing; Phase 9.7, e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let admin: Person;
  let plot: string;
  const storage = new FakeStorage();
  const http = () => request(app.getHttpServer());
  const get = (path: string, who: Person) => http().get(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '');
  const post = (path: string, who: Person, body: object = { reason: WHY }) => http().post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
  const staff = (...rights: StaffRight[]) => staffWith(db, secret, rights, 'Agent Meena', 'OWN');
  const as = (who: { id: string }): DbActor => ({ kind: 'member', userId: who.id, role: 'STAFF' });
  const row = async (id: string) => (await db.query('SELECT * FROM listings WHERE id = $1', [id])).rows[0];
  const log = async (id: string, action: string) => (await db.query('SELECT actor_role, details FROM audit_logs WHERE entity_id = $1 AND action = $2 ORDER BY created_at DESC', [id, action])).rows;
  const phoneOf = () => `9${String(randomInt(0, 1e9)).padStart(9, '0')}`;
  const owner = async (role = 'CUSTOMER', name = 'Kiran Joshi') => {
    const who = await memberWithSessions(db, secret, { role, name });
    const phone = phoneOf();
    await db.query('UPDATE users SET phone_hash = $2, phone_encrypted = $3 WHERE id = $1', [who.id, keyedHash(secret, 'phone', `+91${phone}`), encryptText(secret, 'phone', `+91${phone}`)]);
    return { ...who, phone };
  };
  const put = async (ownerId: string, more: object = {}): Promise<string> => {
    const it = {
      id: randomUUID(), owner_id: ownerId, purpose: 'SELL', status: 'LIVE', type_id: FLAT, city_id: CITY, area_text: 'Zanzarda Road', address_encrypted: encryptText(secret, 'listing-address', 'B-402, Shanti Flats'),
      size: 1000, unit: 'SQFT', price: 4_500_000, bhk: 3, floor: 4, floors: 7, possession: 'READY', sent_at: new Date(Date.now() - 5 * DAY), approved_at: new Date(), live_until: new Date(Date.now() + 50 * DAY), confirmed_at: new Date(), updated_at: new Date(), ...more,
    };
    await db.query(`INSERT INTO listings (${Object.keys(it).join(', ')}) VALUES (${Object.keys(it).map((_, i) => `$${i + 1}`).join(', ')})`, Object.values(it));
    return it.id;
  };
  const waiting = { status: 'WAITING', approved_at: null, live_until: null, confirmed_at: null };
  /** What everybody who looks for a property sees of it. */
  const found = async (id: string, who: Person) => (await get(`properties/${id}`, who)).status;
  const photo = (color: string) => sharp({ create: { width: 900, height: 700, channels: 3, background: color } }).jpeg().toBuffer();
  const file = async (path: string, who: Person, color = '#7a9a6a') => http().post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).set('Content-Type', 'application/octet-stream').send(await photo(color));

  beforeAll(async () => {
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000', S3_ENDPOINT: await storage.start(), S3_REGION: 'ap-south-1', S3_ACCESS_KEY_ID: FAKE_STORAGE_KEY, S3_SECRET_ACCESS_KEY: 'test-only' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    await db.query(`INSERT INTO list_entries (id, kind, name_en, updated_at) VALUES ($1, 'CITY', $2, now())`, [CITY, `Desk ${CITY.slice(0, 6)}`]);
    await db.query(`INSERT INTO list_entries (id, kind, parent_id, name_en, updated_at) VALUES ($1, 'AREA', $2, 'Timbawadi', now())`, [AREA, CITY]);
    plot = (await db.query(`SELECT id FROM list_entries WHERE kind = 'PROPERTY' AND form = 'LAND' LIMIT 1`)).rows[0].id;
    admin = await memberWithSessions(db, secret, { role: 'SUPER_ADMIN' });
  });
  afterAll(async () => {
    await db.end();
    await app.close();
    await storage.stop();
  });

  it('the queue and one property: short email and phone, no agreements, no papers, nothing that a broker keeps off the website', async () => {
    const [seller, broker, officer] = [await owner(), await owner('BROKER', 'Broker Ramesh'), await staff('listings.approve')];
    const id = await put(seller.id, waiting);
    const hidden = await put(broker.id, { off_website: true });
    const private_ = await put(seller.id, { ...waiting, status: 'DRAFT', sent_at: null });
    const paper = randomUUID();
    await db.query(`INSERT INTO listing_files (id, listing_id, owner_id, kind, position, bytes, name) VALUES ($1, $2, $3, 'PDF', 1, 100, 'Sale deed')`, [paper, id, seller.id]);
    const list = (await get('admin/listings?status=WAITING&limit=100', officer).expect(200)).body;
    const line = list.items.find((l: { id: string }) => l.id === id);
    expect(line.owner.email).toMatch(/•|\*/);
    const one = (await get(`admin/listings/${id}`, officer).expect(200)).body;
    expect(one).toMatchObject({ address: 'B-402, Shanti Flats', agreements: [], claims: [], files: [], owner: { fullName: 'Kiran Joshi', phone: `+91 ${seller.phone.slice(0, 2)}••••${seller.phone.slice(6)}` } });
    expect(JSON.stringify(one)).not.toContain(seller.phone.slice(2, 8));
    expect((await get(`admin/listings/${id}`, admin).expect(200)).body.files).toHaveLength(1);
    for (const gone of [hidden, private_]) await get(`admin/listings/${gone}`, officer).expect(404);
    await post(`admin/listings/${hidden}/reject`, officer).expect(409);
    // Only a whole email finds somebody.
    const search = async (q: string) => (await get(`admin/listings?limit=100&q=${encodeURIComponent(q)}`, officer).expect(200)).body.items.some((l: { id: string }) => l.id === id);
    const email = (await db.query('SELECT email FROM users WHERE id = $1', [seller.id])).rows[0].email as string;
    expect([await search(email), await search(email.slice(0, 6))]).toEqual([true, false]);
    // The numbers of the tabs.
    expect((await get('admin/listings/numbers', officer).expect(200)).body.counts.WAITING).toBeGreaterThan(0);
    // Not theirs: the settings and another owner.
    await get('admin/listings/settings', officer).expect(403);
    await post(`admin/listings/${id}/owner`, officer, { memberId: seller.id, reason: WHY }).expect(403);
  });

  it('approve and refuse, one and many, with the reason and the log; no other right does it, not in the database either', async () => {
    const [seller, officer] = [await owner(), await staff('listings.approve')];
    const [a, b, c] = [await put(seller.id, waiting), await put(seller.id, waiting), await put(seller.id, waiting)];
    const others = await staff('listings.edit', 'listings.status', 'listings.check', 'members.view');
    await post(`admin/listings/${a}/approve`, others, {}).expect(403);
    const service = app.get(DatabaseService);
    await expect(service.run(as(others), (d) => d.listing.updateMany({ where: { id: a }, data: { status: 'LIVE', approvedAt: new Date(), liveUntil: new Date(), confirmedAt: new Date() } }))).rejects.toThrow();
    await post(`admin/listings/${a}/approve`, officer, {}).expect(204);
    await post(`admin/listings/${a}/approve`, officer, {}).expect(409);
    expect(await row(a)).toMatchObject({ status: 'LIVE' });
    expect((await row(a)).approved_look).toBeTruthy();
    expect(await found(a, await owner())).toBe(200);
    await post(`admin/listings/${b}/reject`, officer, {}).expect(400);
    expect((await post('admin/listings/together', officer, { ids: [b, c, a], action: 'reject', reason: 'Photos are of another flat' }).expect(200)).body).toEqual({ done: 3, skipped: 0 });
    expect((await get(`my-listings/${b}`, seller).expect(200)).body).toMatchObject({ status: 'REJECTED', rejectReason: 'Photos are of another flat' });
    expect((await log(seller.id, 'listing.reject'))[0]).toMatchObject({ actor_role: 'STAFF', details: { reason: 'Photos are of another flat', property: '3 BHK Flat, Zanzarda Road' } });
    // The right to approve writes no price and hides nothing.
    const d = await put(seller.id);
    for (const data of [{ price: 1n }, { ownerId: officer.id }, { heldAt: new Date(), heldReason: 'x' }, { status: 'SOLD', soldAt: new Date() }, { offWebsite: true }]) await expect(service.run(as(officer), (x) => x.listing.updateMany({ where: { id: d }, data }))).rejects.toThrow();
  });

  it('puts it right where it stands: a Live one stays Live, the log says what, the owner sees when', async () => {
    const [seller, agent] = [await owner(), await staff('listings.edit')];
    const id = await put(seller.id);
    const before = await row(id);
    const fix = (answers: object, more: object = {}, on = id) => post(`admin/listings/${on}/correct`, agent, { answers, reason: WHY, ...more });
    await fix({ price: 4_200_000 }, { reason: '' }).expect(400);
    await fix({ price: 4_200_000, areaId: AREA, address: 'B-403, Shanti Flats' }).expect(204);
    const now = await row(id);
    expect(now).toMatchObject({ status: 'LIVE', price: '4200000', area_id: AREA, area_text: null });
    expect(now.live_until).toEqual(before.live_until);
    const [entry] = await log(seller.id, 'listing.correct');
    expect(entry).toMatchObject({ actor_role: 'STAFF', details: { reason: WHY, from: 4_500_000, to: 4_200_000 } });
    expect(entry!.details.corrected.sort()).toEqual(['address', 'areaId', 'areaText', 'price']);
    // Neither the old nor the new house number stands in the log.
    expect(JSON.stringify(entry)).not.toMatch(/B-40/);
    expect((await get(`my-listings/${id}`, seller).expect(200)).body.correctedAt).toBeTruthy();
    // Another kind: what only a flat has goes away; and it stays complete.
    await fix({ size: null }).expect(409, { statusCode: 409, code: 'LISTING_NOT_COMPLETE' });
    await fix({ typeId: plot }).expect(204);
    expect(await row(id)).toMatchObject({ type_id: plot, bhk: null, status: 'LIVE' });
    // What cannot be put right here: sell or rent, whose it is, a draft of the member.
    for (const answers of [{ purpose: 'RENT' }, { ownerName: 'X' }, { whose: 'MINE' }, { step: 'type' }]) await fix(answers).expect(400);
    await fix({ price: 1 }, {}, await put(seller.id, { ...waiting, status: 'DRAFT' })).expect(404);
    // Super Admin does the same.
    await post(`admin/listings/${id}/correct`, admin, { answers: { price: 4_100_000 }, reason: WHY }).expect(204);
    // The database: only the answers.
    const service = app.get(DatabaseService);
    for (const data of [{ status: 'REJECTED', rejectReason: 'x' }, { liveUntil: new Date() }, { ownerId: agent.id }, { deletedAt: new Date() }, { isTest: true }]) await expect(service.run(as(agent), (d) => d.listing.updateMany({ where: { id }, data }))).rejects.toThrow();
  });

  it('photos: another order, one taken away, a better one added; a rented one that was put right goes up again without a new check', async () => {
    const [seller, agent] = [await owner(), await staff('listings.edit')];
    const id = await put(seller.id, { purpose: 'RENT', price: 12_000, deposit: 24_000, possession: null, tenants: ['FAMILY'], furnishing: 'SEMI' });
    const [one, two, three] = [randomUUID(), randomUUID(), randomUUID()];
    for (const [i, f] of [one, two, three].entries()) await db.query(`INSERT INTO listing_files (id, listing_id, owner_id, kind, position, bytes) VALUES ($1, $2, $3, 'PHOTO', $4, 100)`, [f, id, seller.id, i + 1]);
    await post(`admin/listings/${id}/correct`, agent, { answers: {}, photos: [three, one, randomUUID()], reason: WHY }).expect(204);
    const files = async () => (await get(`my-listings/${id}`, seller).expect(200)).body.files.map((f: { id: string }) => f.id);
    expect(await files()).toEqual([three, one]);
    expect((await log(seller.id, 'listing.correct'))[0]!.details.corrected).toEqual(['photos']);
    expect((await file(`admin/listings/${id}/files?kind=PHOTO`, agent)).status).toBe(400);
    const added = await file(`admin/listings/${id}/files?kind=PHOTO&reason=${encodeURIComponent('Sent on WhatsApp')}`, agent);
    expect(added.status).toBe(200);
    expect(await files()).toEqual([three, one, added.body.id]);
    expect((await db.query('SELECT owner_id FROM listing_files WHERE id = $1', [added.body.id])).rows[0].owner_id).toBe(seller.id);
    expect(await log(seller.id, 'listing.photo_add')).toHaveLength(1);
    // A paper that staff cannot see counts too, else "on rent again" would never find it as it was approved.
    await db.query(`INSERT INTO listing_files (id, listing_id, owner_id, kind, position, bytes, name) VALUES ($1, $2, $3, 'PDF', 1, 100, 'Plan')`, [randomUUID(), id, seller.id]);
    await post(`admin/listings/${id}/correct`, agent, { answers: { price: 12_500 }, reason: WHY }).expect(204);
    expect((await file(`admin/listings/${id}/files?kind=PDF&reason=Papers`, agent)).status).toBe(400);
    // What stands approved is what Aangan made of it.
    await post(`my-listings/${id}/sold`, seller, {}).expect(204);
    expect((await post(`my-listings/${id}/again`, seller, { price: 13_000, deposit: 26_000 }).expect(200)).body).toEqual({ status: 'LIVE' });
  });

  it('sold, renew and end for one who called: only with the right for it', async () => {
    const [seller, agent, editor] = [await owner(), await staff('listings.status'), await staff('listings.edit', 'listings.approve')];
    const id = await put(seller.id);
    for (const step of ['sold', 'renew', 'end', 'hide', 'show']) await post(`admin/listings/${id}/${step}`, editor).expect(403);
    await post(`admin/listings/${id}/renew`, agent).expect(409);
    await post(`admin/listings/${id}/end`, agent, {}).expect(400);
    await post(`admin/listings/${id}/end`, agent).expect(204);
    expect((await get(`my-listings/${id}`, seller).expect(200)).body).toMatchObject({ status: 'EXPIRED', renew: true });
    await post(`admin/listings/${id}/renew`, agent).expect(204);
    expect((await row(id)).live_until.getTime()).toBeGreaterThan(Date.now() + 59 * DAY);
    await post(`admin/listings/${id}/sold`, agent).expect(204);
    expect(await row(id)).toMatchObject({ status: 'SOLD' });
    for (const action of ['listing.end', 'listing.help_renew', 'listing.help_sold']) expect((await log(seller.id, action))[0]).toMatchObject({ actor_role: 'STAFF', details: { reason: WHY, listingId: id } });
    // An owner whose account is not open, and one of his own drafts.
    const closed = await owner();
    const his = await put(closed.id);
    await db.query(`UPDATE users SET status = 'SUSPENDED' WHERE id = $1`, [closed.id]);
    await post(`admin/listings/${his}/sold`, agent).expect(403);
    await post(`admin/listings/${await put(seller.id, { ...waiting, status: 'DRAFT' })}/sold`, agent).expect(404);
  });

  it('hidden by Aangan: nobody finds it, the owner reads why and cannot bring it back himself; shown again it is there', async () => {
    const [seller, agent, visitor] = [await owner(), await staff('listings.status'), await owner()];
    const [id, second] = [await put(seller.id), await put(seller.id, waiting)];
    expect(await found(id, visitor)).toBe(200);
    expect((await post('admin/listings/together/hide', agent, { ids: [id, second], reason: 'Somebody else says it is his' }).expect(200)).body).toEqual({ done: 1, skipped: 1 });
    expect(await found(id, visitor)).toBe(404);
    expect((await http().get(`/api/v1/site/properties/${id}`)).status).toBe(404);
    const mine = (await get(`my-listings/${id}`, seller).expect(200)).body;
    expect(mine).toMatchObject({ status: 'HELD', heldReason: 'Somebody else says it is his', ask: false, renew: false });
    expect((await get('my-listings/summary', seller).expect(200)).body.counts).toMatchObject({ HELD: 1, LIVE: 0 });
    expect((await get('my-listings?status=HELD', seller).expect(200)).body.items).toHaveLength(1);
    expect((await get('my-listings?status=LIVE', seller).expect(200)).body.items).toHaveLength(0);
    for (const step of ['available', 'renew']) await post(`my-listings/${id}/${step}`, seller, {}).expect(409);
    await expect(app.get(DatabaseService).run({ kind: 'member', userId: seller.id, role: 'CUSTOMER' }, (d) => d.listing.updateMany({ where: { id }, data: { heldAt: null, heldReason: null } }))).rejects.toThrow();
    // His account closed and open again: still hidden.
    await db.query(`UPDATE users SET status = 'SUSPENDED' WHERE id = $1`, [seller.id]);
    await db.query(`UPDATE users SET status = 'ACTIVE' WHERE id = $1`, [seller.id]);
    expect(await found(id, visitor)).toBe(404);
    await post(`admin/listings/${id}/show`, agent).expect(204);
    expect(await found(id, visitor)).toBe(200);
    expect((await get(`my-listings/${id}`, seller).expect(200)).body).toMatchObject({ status: 'LIVE', heldReason: null });
    expect((await log(seller.id, 'listing.hide'))[0]!.details.reason).toBe('Somebody else says it is his');
    // Super Admin does each of these steps himself (P1 Master Control "kisi bhi listing ko edit, hide"; Phase 10.14).
    await post(`admin/listings/${id}/hide`, admin).expect(204);
    expect(await found(id, visitor)).toBe(404);
    expect((await log(seller.id, 'listing.hide'))[0]).toMatchObject({ actor_role: 'SUPER_ADMIN', details: { reason: WHY } });
    for (const step of ['show', 'end', 'renew', 'sold']) await post(`admin/listings/${id}/${step}`, admin).expect(204);
    expect((await row(id)).status).toBe('SOLD');
  });

  it('hidden and then "on rent again": it is checked again, never up by itself', async () => {
    const [seller, agent] = [await owner(), await staff('listings.status', 'listings.edit')];
    const id = await put(seller.id, { purpose: 'RENT', price: 12_000, deposit: 24_000, possession: null, tenants: ['FAMILY'], furnishing: 'SEMI' });
    await post(`admin/listings/${id}/correct`, agent, { answers: { price: 11_000 }, reason: WHY }).expect(204);
    await post(`admin/listings/${id}/hide`, agent).expect(204);
    await post(`my-listings/${id}/sold`, seller, {}).expect(204);
    expect((await post(`my-listings/${id}/again`, seller, { price: 12_000, deposit: 24_000 }).expect(200)).body).toEqual({ status: 'WAITING' });
    expect(await row(id)).toMatchObject({ held_at: null, status: 'WAITING' });
  });

  it('puts one in for a member: his draft from the first tap, then the queue; the member may go on himself', async () => {
    const [seller, agent, viewer] = [await owner(), await staff('listings.edit'), await staff('members.view')];
    const start = { memberId: seller.id, purpose: 'SELL', typeId: FLAT };
    await post('help-listings', viewer, start).expect(403);
    const { id } = (await post('help-listings', agent, start).expect(201)).body;
    expect(await row(id)).toMatchObject({ owner_id: seller.id, by_staff: true, status: 'DRAFT' });
    await post(`help-listings/${id}/send`, agent).expect(409, { statusCode: 409, code: 'LISTING_NOT_COMPLETE' });
    await post(`help-listings/${id}/save`, agent, { cityId: CITY, areaId: AREA, size: 900, unit: 'SQFT', price: 3_000_000, bhk: 2, floor: 1, floors: 4, possession: 'READY', step: 'media' }).expect(204);
    const added = await file(`help-listings/${id}/files?kind=PHOTO`, agent);
    expect(added.status).toBe(200);
    await post(`help-listings/${id}/files/${added.body.id}/remove`, agent, {}).expect(204);
    await post(`help-listings/${id}/files/${added.body.id}/restore`, agent, {}).expect(200);
    const full = (await get(`help-listings/${id}`, agent).expect(200)).body;
    expect(full).toMatchObject({ owner: { id: seller.id, fullName: 'Kiran Joshi', role: 'CUSTOMER' }, complete: true, used: 0, byBroker: false });
    expect(JSON.stringify(full)).not.toContain(seller.phone.slice(2));
    // It stands in his own list, and on his page for support.
    expect((await get(`my-listings/${id}`, seller).expect(200)).body).toMatchObject({ status: 'DRAFT', byAangan: true });
    expect((await get(`care/members/${seller.id}`, viewer).expect(200)).body.listings.items[0]).toMatchObject({ id, status: 'DRAFT' });
    await post(`help-listings/${id}/send`, agent, {}).expect(400);
    expect((await post(`help-listings/${id}/send`, agent).expect(200)).body).toEqual({ status: 'WAITING' });
    expect((await log(seller.id, 'listing.help_send'))[0]).toMatchObject({ actor_role: 'STAFF', details: { reason: WHY } });
    // Sent: nothing to write any more. Opened by its owner again: his own, nobody else reads it.
    await post(`help-listings/${id}/save`, agent, { price: 1 }).expect(409);
    await post(`my-listings/${id}/reopen`, seller, {}).expect(204);
    await get(`help-listings/${id}`, agent).expect(404);
    await get(`admin/listings/${id}`, agent).expect(404);
    // Thrown away before it was sent; and never a draft of the member's own.
    const other = (await post('help-listings', agent, start).expect(201)).body.id;
    await post(`help-listings/${other}/remove`, agent, {}).expect(204);
    await get(`my-listings/${other}`, seller).expect(404);
    const own = (await post('my-listings', seller, { purpose: 'SELL', typeId: FLAT }).expect(200)).body.id;
    for (const path of ['save', 'send', 'remove']) await post(`help-listings/${own}/${path}`, agent, path === 'send' ? { reason: WHY } : {}).expect(404);
    expect((await file(`help-listings/${own}/files?kind=PHOTO`, agent)).status).toBe(404);
  });

  it('for a broker it stops before "Whose is it?": he says it himself, and staff never read it', async () => {
    const [broker, agent, officer] = [await owner('BROKER', 'Broker Ramesh'), await staff('listings.edit'), await staff('listings.approve', 'listings.edit', 'listings.status', 'listings.check', 'members.view')];
    const { id } = (await post('help-listings', agent, { memberId: broker.id, purpose: 'SELL', typeId: FLAT }).expect(201)).body;
    await post(`help-listings/${id}/save`, agent, { cityId: CITY, areaId: AREA, size: 900, unit: 'SQFT', price: 3_000_000, bhk: 2, floor: 1, floors: 4, possession: 'READY', whose: 'OWNER', ownerName: 'Hansaben', ownerPhone: '9876500000' }).expect(204);
    expect((await db.query('SELECT whose, name_encrypted, phone_encrypted FROM listing_owners WHERE listing_id = $1', [id])).rows).toEqual([{ whose: null, name_encrypted: null, phone_encrypted: null }]);
    expect((await post(`help-listings/${id}/send`, agent).expect(200)).body).toEqual({ status: 'DRAFT' });
    const his = (await get(`my-listings/${id}`, broker).expect(200)).body;
    expect(his).toMatchObject({ status: 'DRAFT', step: 'owner', byBroker: true, whose: null });
    await post(`my-listings/${id}/send`, broker, {}).expect(409);
    await post(`my-listings/${id}/save`, broker, { whose: 'OWNER', ownerName: 'Hansaben Vala', ownerPhone: '9876500000' }).expect(204);
    await post(`my-listings/${id}/send`, broker, {}).expect(200);
    for (const path of [`admin/listings/${id}`, `admin/listings?limit=100&q=Hansaben`, `care/members/${broker.id}`]) {
      const answer = JSON.stringify((await get(path, officer).expect(200)).body);
      expect(answer).not.toMatch(/Hansaben|9876500000|"whose":"/);
    }
    const service = app.get(DatabaseService);
    expect(await service.run(as(officer), (d) => d.listingOwner.count())).toBe(0);
    // Whose account cannot have one: a vendor, one that is not open, one of the staff.
    const pending = await memberWithSessions(db, secret, { role: 'CUSTOMER', status: 'PENDING' });
    for (const [memberId, status] of [[(await owner('VENDOR')).id, 404], [officer.id, 404], [randomUUID(), 404], [pending.id, 403]] as const) await post('help-listings', agent, { memberId, purpose: 'SELL', typeId: FLAT }).expect(status);
    await expect(service.run(as(agent), (d) => d.listing.create({ data: { ownerId: pending.id, purpose: 'SELL', byStaff: true } }))).rejects.toThrow();
    await expect(service.run(as(agent), (d) => d.listing.create({ data: { ownerId: broker.id, purpose: 'SELL' } }))).rejects.toThrow();
  });

  it('reports of members: who may check reads them and says "all fine"; whose they are stays short', async () => {
    const [seller, buyer, checker] = [await owner(), await owner('CUSTOMER', 'Buyer Bina'), await staff('listings.check')];
    const id = await put(seller.id);
    await db.query(`INSERT INTO listing_reports (id, listing_id, from_id, reason) VALUES ($1, $2, $3, 'SOLD')`, [randomUUID(), id, buyer.id]);
    const { reports } = (await get(`admin/listings/${id}`, checker).expect(200)).body;
    expect(reports).toMatchObject([{ reason: 'SOLD', by: { fullName: 'Buyer Bina' } }]);
    expect(reports[0].by.email).toMatch(/•|\*/);
    expect((await get(`admin/listings/${id}`, await staff('listings.edit')).expect(200)).body.reports).toEqual([]);
    await expect(app.get(DatabaseService).run(as(checker), (d) => d.listingReport.updateMany({ where: { listingId: id }, data: { reason: 'OTHER' } }))).rejects.toThrow();
    await post(`admin/listings/${id}/reports-done`, checker, {}).expect(204);
    expect((await get(`admin/listings/${id}`, admin).expect(200)).body.reports).toEqual([]);
  });

  it('test and real never meet', async () => {
    const test = (await db.query(`SELECT id FROM users WHERE is_test AND role = 'CUSTOMER' LIMIT 1`)).rows[0].id as string;
    const [id, everything] = [await put(test, { is_test: true }), await staff('listings.approve', 'listings.edit', 'listings.status', 'listings.check', 'members.view')];
    await get(`admin/listings/${id}`, everything).expect(404);
    expect((await get('admin/listings?test=1&limit=100', everything).expect(200)).body.items).toEqual([]);
    for (const step of ['approve', 'reject']) await post(`admin/listings/${id}/${step}`, everything).expect(409);
    for (const step of ['hide', 'sold', 'end']) await post(`admin/listings/${id}/${step}`, everything).expect(404);
    await post(`admin/listings/${id}/correct`, everything, { answers: { price: 1000 }, reason: WHY }).expect(404);
    await post('help-listings', everything, { memberId: test, purpose: 'SELL', typeId: FLAT }).expect(404);
  });
});
