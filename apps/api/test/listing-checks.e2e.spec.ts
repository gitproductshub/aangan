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
import { ListingDoublesService } from '../src/listings/listing-doubles.service.js';
import { MessagingService } from '../src/messaging/messaging.service.js';
import { FAKE_STORAGE_KEY, FakeStorage } from './fake-storage.js';
import { memberWithSessions, staffWith } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
const DAY = 86_400_000;
const CITY = randomUUID();
const FLAT = '01992000-0000-7000-8000-000000000101';
const WHY = 'Both are the same flat';

describe('Two that look the same, poor photos, Featured, codes and the locker for staff (P7; Phase 9.8, e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let admin: Person;
  let checker: Person;
  const storage = new FakeStorage();
  const http = () => request(app.getHttpServer());
  const get = (path: string, who: Person) => http().get(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '');
  const post = (path: string, who: Person, body: object = { reason: WHY }) => http().post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
  const staff = (...rights: StaffRight[]) => staffWith(db, secret, rights, 'Officer Hina', 'ALL');
  const as = (who: { id: string }): DbActor => ({ kind: 'member', userId: who.id, role: 'STAFF' });
  const row = async (id: string) => (await db.query('SELECT * FROM listings WHERE id = $1', [id])).rows[0];
  const log = async (id: string, action: string) => (await db.query('SELECT actor_role, details FROM audit_logs WHERE entity_id = $1 AND action = $2 ORDER BY created_at DESC', [id, action])).rows;
  /** The service takes 40 at a time and other tests leave their properties in the same database: go on until those of this test had their turn. */
  const compare = async () => {
    for (let turn = 0; turn < 40; turn++) {
      await app.get(ListingDoublesService).run();
      const { rows } = await db.query(`SELECT 1 FROM listings WHERE city_id = $1 AND compared_at IS NULL AND deleted_at IS NULL AND status IN ('WAITING', 'LIVE') LIMIT 1`, [CITY]);
      if (rows.length === 0) return;
    }
  };
  const owner = async (role = 'CUSTOMER', name = 'Kiran Joshi') => {
    const who = await memberWithSessions(db, secret, { role, name });
    const phone = `9${String(randomInt(0, 1e9)).padStart(9, '0')}`;
    await db.query('UPDATE users SET phone_hash = $2, phone_encrypted = $3 WHERE id = $1', [who.id, keyedHash(secret, 'phone', `+91${phone}`), encryptText(secret, 'phone', `+91${phone}`)]);
    return { ...who, phone, email: `t-${who.id}@example.com` };
  };
  const put = async (ownerId: string, area: string, more: object = {}): Promise<string> => {
    const it = {
      id: randomUUID(), owner_id: ownerId, purpose: 'SELL', status: 'LIVE', type_id: FLAT, city_id: CITY, area_text: area, address_encrypted: encryptText(secret, 'listing-address', 'B-402, Shanti Flats'),
      size: 1000, unit: 'SQFT', price: 4_500_000, bhk: 3, floor: 4, floors: 7, possession: 'READY', sent_at: new Date(Date.now() - 5 * DAY), approved_at: new Date(), live_until: new Date(Date.now() + 50 * DAY), confirmed_at: new Date(), updated_at: new Date(), ...more,
    };
    await db.query(`INSERT INTO listings (${Object.keys(it).join(', ')}) VALUES (${Object.keys(it).map((_, i) => `$${i + 1}`).join(', ')})`, Object.values(it));
    return it.id;
  };
  /** A picture that is one of its own for every seed. */
  const picture = (seed: number, { width = 1200, height = 900, blur = 0 } = {}) => {
    const spots = Array.from({ length: 60 }, (_, i) => {
      const at = (n: number) => ((seed * 9301 + i * 49297 + n * 233280) * 7919) % 997;
      return `<rect x="${at(1) % 100}%" y="${at(2) % 100}%" width="${8 + (at(3) % 25)}%" height="${8 + (at(4) % 25)}%" fill="rgb(${at(5) % 255},${at(6) % 255},${at(7) % 255})"/>`;
    }).join('');
    const drawn = sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#999"/>${spots}</svg>`));
    return (blur ? drawn.blur(blur) : drawn).jpeg().toBuffer();
  };
  const photo = async (who: Person, listing: string, file: Buffer): Promise<string> =>
    (await http().post(`/api/v1/my-listings/${listing}/files?kind=PHOTO`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).set('Content-Type', 'application/octet-stream').send(file)).body.id as string;
  /** A draft gets its photos from its owner, then it is up. */
  const withPhotos = async (who: Person, area: string, files: Buffer[], more: object = {}): Promise<string> => {
    const id = await put(who.id, area, { status: 'DRAFT', approved_at: null, live_until: null, confirmed_at: null, sent_at: null, ...more });
    for (const file of files) expect(await photo(who, id, file)).toBeTruthy();
    await db.query(`UPDATE listings SET status = 'LIVE', sent_at = now(), approved_at = now(), confirmed_at = now(), live_until = now() + interval '50 days' WHERE id = $1`, [id]);
    return id;
  };
  const pairsOf = async (id: string, who = checker) => (await get(`admin/checks/doubles?of=${id}`, who).expect(200)).body.items as { id: string; signs: string[]; photos: number; join: boolean; pair: { id: string }[] }[];

  beforeAll(async () => {
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000', S3_ENDPOINT: await storage.start(), S3_REGION: 'ap-south-1', S3_ACCESS_KEY_ID: FAKE_STORAGE_KEY, S3_SECRET_ACCESS_KEY: 'test-only-secret', S3_BUCKET: 'aangan-files' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    await db.query(`INSERT INTO list_entries (id, kind, name_en, updated_at) VALUES ($1, 'CITY', $2, now())`, [CITY, `Check ${CITY.slice(0, 6)}`]);
    // What other tests left in this database had its turn: on a slow computer that alone took longer than one test may.
    await db.query('UPDATE listing_files SET looked_at = now() WHERE looked_at IS NULL');
    await db.query('UPDATE listings SET compared_at = now() WHERE compared_at IS NULL');
    admin = await memberWithSessions(db, secret, { role: 'SUPER_ADMIN' });
    checker = await staff('listings.check');
  });
  afterAll(async () => {
    await db.end();
    await app.close();
    await storage.stop();
  });

  describe('Two that look the same', () => {
    it('finds the same photo at another member, the same flat of the same member, and one like it of somebody else; what is different stays alone', async () => {
      const [one, two] = [await owner(), await owner('CUSTOMER', 'Meera Vyas')];
      const [a, b] = [await withPhotos(one, 'Alpha Road', [await picture(1)]), await withPhotos(two, 'Beta Road', [await sharp(await picture(1)).resize(800).jpeg({ quality: 60 }).toBuffer()], { size: 2000 })];
      const c = await put(one.id, 'Alpha Road', { size: 1030, price: 4_000_000 });
      const d = await put(two.id, 'Alpha Road', { size: 1010, price: 4_550_000 });
      const alone = await put(two.id, 'Alpha Road', { size: 1500 });
      await compare();
      const seen = await pairsOf(a);
      const other = (x: { pair: { id: string }[] }) => x.pair.find((p) => p.id !== a)?.id;
      expect(new Map(seen.map((x) => [other(x), [x.signs, x.photos, x.join]]))).toEqual(new Map([[b, [['PHOTO'], 1, false]], [c, [['OWNER'], 0, true]], [d, [['ALIKE'], 0, false]]]));
      expect((await pairsOf(alone))).toEqual([]);
      // Staff see the email of the owners only short, Super Admin in full.
      expect(JSON.stringify(seen)).not.toContain(one.email);
      expect(JSON.stringify(await pairsOf(a, admin))).toContain(one.email);
    });

    it('never one that a broker keeps off the website, nor a draft, nor the many plots of one developer', async () => {
      const [broker, seller, developer] = [await owner('BROKER'), await owner(), await owner('DEVELOPER')];
      const up = await put(seller.id, 'Gamma Road');
      const hidden = await put(broker.id, 'Gamma Road', { off_website: true });
      await put(seller.id, 'Gamma Road', { status: 'DRAFT', approved_at: null, live_until: null, confirmed_at: null, sent_at: null });
      await put(developer.id, 'Delta Road');
      const plot = await put(developer.id, 'Delta Road');
      await compare();
      expect([await pairsOf(up), await pairsOf(hidden), await pairsOf(plot)]).toEqual([[], [], []]);
      expect((await db.query('SELECT count(*)::int AS n FROM listing_doubles WHERE first_id = $1 OR second_id = $1', [hidden])).rows[0].n).toBe(0);
    });

    it('"Two different ones": the pair never comes back, also when one of them changes', async () => {
      const seller = await owner();
      const [a, b] = [await put(seller.id, 'Epsilon Road'), await put(seller.id, 'Epsilon Road')];
      await compare();
      const [pair] = await pairsOf(a);
      await post(`admin/checks/doubles/${pair!.id}/different`, checker, {}).expect(204);
      await post(`admin/checks/doubles/${pair!.id}/different`, checker, {}).expect(409);
      await db.query('UPDATE listings SET price = price + 1000 WHERE id = $1', [b]);
      expect((await row(b)).compared_at).toBeNull();
      await compare();
      expect(await pairsOf(a)).toEqual([]);
      expect(await log(seller.id, 'listing.not_double')).toHaveLength(1);
    });

    it('one of the two is taken down, with the reason for its owner', async () => {
      const [one, two] = [await owner(), await owner()];
      const [a, b] = [await put(one.id, 'Zeta Road'), await put(two.id, 'Zeta Road')];
      await compare();
      const [pair] = await pairsOf(a);
      await post(`admin/checks/doubles/${pair!.id}/remove`, checker, { listingId: randomUUID(), reason: WHY }).expect(404);
      await post(`admin/checks/doubles/${pair!.id}/remove`, checker, { listingId: b }).expect(400);
      await post(`admin/checks/doubles/${pair!.id}/remove`, checker, { listingId: b, reason: WHY }).expect(204);
      expect([(await row(a)).status, (await row(b)).status, (await row(b)).reject_reason]).toEqual(['LIVE', 'REJECTED', WHY]);
      expect((await log(two.id, 'listing.reject'))[0]).toMatchObject({ actor_role: 'STAFF', details: { reason: WHY } });
      expect((await db.query('SELECT outcome, decided_by FROM listing_doubles WHERE id = $1', [pair!.id])).rows).toEqual([{ outcome: 'REMOVED', decided_by: checker.id }]);
    });

    it('two of one member become one: photos, hearts and questions go along, once each', async () => {
      const [seller, buyer, both] = [await owner(), await owner('CUSTOMER', 'Raj Buyer'), await owner('CUSTOMER', 'Nita Both')];
      const stays = await withPhotos(seller, 'Eta Road', [await picture(21), await picture(22)]);
      const gone = await withPhotos(seller, 'Eta Road', [await picture(21), await picture(23)]);
      for (const [who, listing] of [[buyer, gone], [both, gone], [both, stays]] as const) {
        await db.query('INSERT INTO saved_listings (id, user_id, listing_id) VALUES (gen_random_uuid(), $1, $2)', [who.id, listing]);
        await db.query('INSERT INTO enquiries (id, listing_id, from_id, to_id) VALUES (gen_random_uuid(), $1, $2, $3)', [listing, who.id, seller.id]);
      }
      await compare();
      const [pair] = await pairsOf(gone);
      expect(pair).toMatchObject({ join: true, photos: 1 });
      expect((await post(`admin/checks/doubles/${pair!.id}/join`, checker, { listingId: stays, reason: WHY }).expect(200)).body).toEqual({ photos: 1 });
      expect([(await row(stays)).status, (await row(gone)).status, (await row(gone)).joined_into_id]).toEqual(['LIVE', 'REJECTED', stays]);
      expect((await get(`properties/${stays}`, buyer).expect(200)).body.files.filter((f: { kind: string }) => f.kind === 'PHOTO')).toHaveLength(3);
      const of = async (sql: string) => (await db.query(sql, [stays])).rows[0].n;
      expect([await of('SELECT count(*)::int AS n FROM saved_listings WHERE listing_id = $1'), await of('SELECT count(*)::int AS n FROM enquiries WHERE listing_id = $1')]).toEqual([2, 2]);
      expect((await log(seller.id, 'listing.join'))[0].details).toMatchObject({ listingId: stays, reason: WHY, photos: 1 });
      await post(`admin/checks/doubles/${pair!.id}/join`, checker, { listingId: stays, reason: WHY }).expect(409);
    });

    it('two of different members never become one, nor one that a broker has an agreement about; the database says no too', async () => {
      const [one, two] = [await owner(), await owner()];
      const [a, b] = [await put(one.id, 'Theta Road'), await put(two.id, 'Theta Road')];
      await compare();
      const [pair] = await pairsOf(a);
      await post(`admin/checks/doubles/${pair!.id}/join`, checker, { listingId: a, reason: WHY }).expect(409);
      const database = app.get(DatabaseService);
      expect(await database.run(as(checker), (d) => d.$queryRaw`SELECT app_join_listings(${b}::uuid, ${a}::uuid, 20) AS n`)).toEqual([{ n: null }]);
      const viewer = await staff('members.view', 'listings.edit');
      expect(await database.run(as(viewer), (d) => d.$queryRaw`SELECT app_join_listings(${b}::uuid, ${a}::uuid, 20) AS n`)).toEqual([{ n: null }]);
      expect(await database.run(as(viewer), (d) => d.listingDouble.count())).toBe(0);
      await expect(database.run(as(checker), (d) => d.listing.updateMany({ where: { id: a }, data: { joinedIntoId: b } }))).rejects.toThrow();
      await expect(database.run(as(checker), (d) => d.listing.updateMany({ where: { id: a }, data: { price: 1 } }))).rejects.toThrow();
      expect((await row(b)).status).toBe('LIVE');
    });

    it('test accounts and real members never meet', async () => {
      const [real, test] = [await owner(), (await db.query(`SELECT id FROM users WHERE is_test AND role = 'CUSTOMER' LIMIT 1`)).rows[0] as { id: string }];
      const [a, b, c] = [await put(real.id, 'Iota Road'), await put(test.id, 'Iota Road', { is_test: true }), await put(test.id, 'Iota Road', { is_test: true })];
      await compare();
      expect(await pairsOf(a)).toEqual([]);
      expect(await pairsOf(b)).toEqual([]);
      expect((await pairsOf(b, admin)).map((p) => p.pair.map((x) => x.id).sort())).toEqual([[b, c].sort()]);
    });
  });

  describe('Photos', () => {
    it('finds a small and a blurry one; "good enough" and "take it out", never the last one', async () => {
      const seller = await owner();
      const id = await withPhotos(seller, 'Kappa Road', [await picture(31), await picture(32, { width: 400, height: 300 }), await picture(33, { blur: 30 })]);
      const good = await withPhotos(seller, 'Lambda Road', [await picture(34)]);
      await compare();
      const mine = async () => ((await get('admin/checks/photos?limit=100', admin).expect(200)).body.items as { id: string; files: { id: string; hints: string[] }[] }[]).find((x) => x.id === id);
      const found = await mine();
      expect(found?.files.map((f) => f.hints)).toEqual([['SMALL'], ['BLURRY']]);
      expect((await get('admin/checks/photos?limit=100', admin)).body.items.some((x: { id: string }) => x.id === good)).toBe(false);
      await post(`admin/checks/photos/${id}/files/${found!.files[1]!.id}/remove`, checker, {}).expect(400);
      await post(`admin/checks/photos/${id}/files/${found!.files[1]!.id}/remove`, checker).expect(204);
      await post(`admin/checks/photos/${id}/files/${found!.files[1]!.id}/remove`, checker).expect(404);
      expect((await get(`properties/${id}`, seller).expect(200)).body.files).toHaveLength(2);
      expect((await row(id)).corrected_at).not.toBeNull();
      await post(`admin/checks/photos/${id}/fine`, checker, {}).expect(204);
      await post(`admin/checks/photos/${id}/fine`, checker, {}).expect(409);
      expect(await mine()).toBeUndefined();
      const [only] = (await db.query(`SELECT id FROM listing_files WHERE listing_id = $1`, [good])).rows;
      expect((await post(`admin/checks/photos/${good}/files/${only.id}/remove`, checker).expect(409)).body.code).toBe('LAST_PHOTO');
      expect((await log(seller.id, 'listing.photo_remove'))[0].details).toMatchObject({ listingId: id, reason: WHY });
    });
  });

  it('Featured: support only hands it on to Super Admin, once at a time; the owner sees his request, not the note', async () => {
    const [seller, agent] = [await owner(), await staff('tickets.work', 'listings.status', 'members.view')];
    const id = await put(seller.id, 'Mu Road');
    const ask = { listingId: id, source: 'CALL', words: 'He wants it on top for a week' };
    await post('tickets/featured', checker, ask).expect(403);
    const made = (await post('tickets/featured', agent, ask).expect(201)).body;
    expect((await post('tickets/featured', agent, ask).expect(409)).body.code).toBe('FEATURED_ASKED');
    expect((await get(`tickets/${made.id}`, admin).expect(200)).body).toMatchObject({ sentTo: 'ADMIN', category: 'PAYMENT', listing: { id }, list: [{ event: 'BY_CALL', words: ask.words }, { event: 'FEATURED', internal: true }] });
    const his = JSON.stringify((await get(`my-tickets/${made.id}`, seller).expect(200)).body);
    expect(his).toContain(ask.words);
    expect(his).not.toContain('FEATURED');
    await db.query(`UPDATE listings SET status = 'WAITING', approved_at = NULL, live_until = NULL, confirmed_at = NULL WHERE id = $1`, [id]);
    await post('tickets/featured', agent, ask).expect(409);
  });

  it('a login code once more: how the last one stands, never the code; the same limits as for the member', async () => {
    const [member, agent] = [await owner(), await staff('members.view', 'members.login')];
    const sent: string[] = [];
    const messaging = app.get(MessagingService);
    const [can, send] = [messaging.canSend.bind(messaging), messaging.sendEmailOtp.bind(messaging)];
    Object.assign(messaging, { canSend: () => true, sendEmailOtp: (to: string, code: string) => Promise.resolve(void sent.push(to, code)) });
    try {
      const code = async (who = agent) => (await get(`care/members/${member.id}`, who).expect(200)).body.help?.code;
      expect(await code()).toEqual({ sentAt: null, used: false, why: null, waitUntil: null });
      expect(await code(await staff('members.view'))).toBeNull();
      const body = { locale: 'hi', reason: 'The email did not come' };
      await post(`care/members/${member.id}/code`, await staff('members.view'), body).expect(403);
      const res = await post(`care/members/${member.id}/code`, agent, body).expect(204);
      expect(sent[0]).toBe(member.email);
      expect(JSON.stringify([res.body, await code()])).not.toContain(sent[1]);
      expect(await code()).toMatchObject({ used: false, why: null, sentAt: expect.any(String) });
      await post(`care/members/${member.id}/code`, agent, body).expect(429);
      expect(await log(member.id, 'member.code_sent')).toEqual([{ actor_role: 'STAFF', details: { reason: body.reason } }]);
      await db.query(`UPDATE otp_challenges SET locked_until = now() + interval '10 minutes' WHERE created_at > now() - interval '1 minute' AND purpose = 'LOGIN'`);
      expect(await code()).toMatchObject({ why: 'WRONG', waitUntil: expect.any(String) });
    } finally {
      Object.assign(messaging, { canSend: can, sendEmailOtp: send });
    }
  });
});
