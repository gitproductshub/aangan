import 'reflect-metadata';
import { randomInt, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { visitAt } from '@aangan/validation';
import { createApp } from '../src/bootstrap.js';
import { encryptText, keyedHash } from '../src/common/crypto.js';
import { type DbActor, DatabaseService } from '../src/database/database.service.js';
import { GoneFilesService } from '../src/listings/gone-files.service.js';
import { FAKE_STORAGE_KEY, FakeStorage } from './fake-storage.js';
import { memberWithSessions } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
type Role = 'BROKER' | 'CUSTOMER' | 'STAFF' | 'SUPER_ADMIN';
const DAY = 24 * 3_600_000;
const FLAT = '01992000-0000-7000-8000-000000000101';
const PLOT = '01992000-0000-7000-8000-000000000105';
const on = (days: number, hour = 11) => visitAt(new Date(Date.now() + days * DAY + 5.5 * 3_600_000).toISOString().slice(0, 10), hour);
const OWNER = { kind: 'OWNER', name: 'Zaverchand Malaviya', phone: '9825011111' };
const HOME = { purpose: 'SELL', typeId: FLAT, place: 'Kalwa Chowk', address: 'B-402, Ratnasagar Flats', price: 4_500_000, size: 1200, unit: 'SQFT', bhk: 3, note: 'Wants it quiet', contactId: null, owner: null };
const NOTE = { text: 'Meet him\nabout the papers', remindAt: null, contactId: null, propertyId: null };
const PDF = Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << >>\nsecret paper inside\n%%EOF');
/** What nobody but the broker may ever read. */
const SECRET = /Zaverchand|Malaviya|9825011111|Kalwa|Ratnasagar|quiet|Meet him|Aadhaar|secret paper/i;

// The private diary of a broker (P4 "Mera Private Data", V3-10; Phase 5.5): the tests that nobody else gets anything come first.
describe('Private diary of a broker (e2e)', () => {
  const storage = new FakeStorage();
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let admin: Person;
  let broker: Person;
  let other: Person;
  let picture: Buffer;

  const get = (path: string, who: Person = broker) => request(app.getHttpServer()).get(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '');
  const post = (path: string, who: Person = broker, body: object = {}) => request(app.getHttpServer()).post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
  const d = (path: string, who: Person = broker) => get(`broker/diary/${path}`, who);
  const put = (path: string, body: object = {}, who: Person = broker) => post(`broker/diary/${path}`, who, body);
  const send = (path: string, file: Buffer, who: Person = broker) => request(app.getHttpServer()).post(`/api/v1/broker/diary/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).set('Content-Type', 'application/octet-stream').send(file);
  const bytes = (url: string, who: Person | null = broker) =>
    request(app.getHttpServer()).get(url).set('Cookie', who?.cookies[0] ?? '').buffer(true).parse((res, done) => {
      const parts: Buffer[] = [];
      res.on('data', (c: Buffer) => parts.push(c));
      res.on('end', () => done(null, Buffer.concat(parts)));
    });
  const make = async (role: Role = 'BROKER', name = 'Bharat Properties') => {
    const who = await memberWithSessions(db, secret, { role, name });
    const phone = `98${String(randomInt(100_000_000)).padStart(8, '0')}`;
    await db.query('UPDATE users SET phone_encrypted = $2, phone_hash = $3 WHERE id = $1', [who.id, encryptText(secret, 'phone', phone), keyedHash(secret, 'phone', `${phone}${who.id}`)]);
    return who;
  };
  const add = async (path: string, body: object, who: Person = broker): Promise<string> => (await put(path, body, who).expect(200)).body.id;
  const list = async (path: string, who: Person = broker) => (await d(path, who).expect(200)).body;
  const as = (who: { id: string }, role: Role) => ({ kind: 'member', userId: who.id, role }) as DbActor;
  /** One of everything. */
  const fill = async () => {
    const contact = await add('contacts', OWNER);
    const property = await add('property', { ...HOME, contactId: contact });
    const note = await add('notes', { ...NOTE, remindAt: on(1), contactId: contact });
    const photo = (await send(`property/${property}/photos`, picture).expect(200)).body.id as string;
    const file = (await send('files?kind=PDF', PDF).expect(200)).body.id as string;
    await put(`files/${file}`, { name: 'Aadhaar of owner' }).expect(204);
    return { contact, property, note, photo, file };
  };

  beforeAll(async () => {
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000', S3_ENDPOINT: await storage.start(), S3_REGION: 'ap-south-1', S3_ACCESS_KEY_ID: FAKE_STORAGE_KEY, S3_SECRET_ACCESS_KEY: 'test-only' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    admin = await make('SUPER_ADMIN', 'Aangan');
    picture = await sharp({ create: { width: 900, height: 600, channels: 3, background: '#7a9a6a' } }).withExif({ IFD0: { Copyright: 'secret paper' } }).jpeg().toBuffer();
  });
  beforeEach(async () => {
    [broker, other] = [await make(), await make('BROKER', 'Other Broker')];
  });
  afterEach(() => vi.restoreAllMocks());
  afterAll(async () => {
    await db.end();
    await app.close();
    await storage.stop();
  });

  describe('Only he sees it', () => {
    it('another broker finds nothing, counts nothing, opens nothing and changes nothing', async () => {
      const mine = await fill();
      const before = [await list(`contacts/${mine.contact}`), await list(`property/${mine.property}`), await list('files')];
      for (const path of ['contacts', 'contacts?q=Zaver', 'contacts?q=9825011111', 'property', 'property?q=Kalwa', 'notes?show=NOTES', 'notes?show=DONE', 'files', 'files?q=Aadhaar']) expect(await list(path, other), path).toEqual({ items: [], nextCursor: null, total: 0 });
      expect(await list('reminders', other)).toEqual([]);
      expect(await list('export', other)).toEqual({ contacts: [], properties: [], notes: [], files: [] });
      expect((await get('broker/customers/number', other).expect(200)).body).toEqual({ today: 0, notes: 0 });
      expect((await get('broker/customers/day', other).expect(200)).body.notes).toEqual([]);
      const tries: [string, object][] = [
        [`contacts/${mine.contact}`, OWNER], [`contacts/${mine.contact}/remove`, {}], [`contacts/${mine.contact}/restore`, {}],
        [`property/${mine.property}`, HOME], [`property/${mine.property}/remove`, {}], [`property/${mine.property}/restore`, {}],
        [`notes/${mine.note}`, { text: 'x' }], [`notes/${mine.note}/done`, { done: true }], [`notes/${mine.note}/remove`, {}], [`notes/${mine.note}/restore`, {}],
        [`files/${mine.file}`, { name: 'x' }], [`files/${mine.file}/remove`, {}], [`files/${mine.file}/restore`, {}],
        // His own things never hang at something of somebody else.
        ['notes', { ...NOTE, contactId: mine.contact }], ['notes', { ...NOTE, propertyId: mine.property }], ['property', { ...HOME, contactId: mine.contact }],
      ];
      for (const [path, body] of tries) {
        const answer = await put(path, body, other).expect(404);
        expect(answer.body.code, path).toBe('DIARY_GONE');
        expect(JSON.stringify(answer.body)).not.toMatch(SECRET);
      }
      expect((await send(`property/${mine.property}/photos`, picture, other).expect(404)).body.code).toBe('DIARY_GONE');
      for (const path of [`contacts/${mine.contact}`, `property/${mine.property}`, `files/${mine.file}/file`, `files/${mine.photo}/big`, `files/${mine.photo}/small`]) expect((await d(path, other).expect(404)).body.code, path).toBe('DIARY_GONE');
      expect([await list(`contacts/${mine.contact}`), await list(`property/${mine.property}`), await list('files')]).toEqual(before);
      // The same number in two diaries: each has his own, and nothing tells one of the other.
      expect((await put('contacts', OWNER, other).expect(200)).body.known).toBe(false);
    });

    it('a customer, staff, Super Admin and a visitor have no way to it; no list, search, change log or log line shows a word', async () => {
      const said: string[] = [];
      for (const out of ['stdout', 'stderr'] as const) vi.spyOn(process[out], 'write').mockImplementation((text) => (said.push(String(text)), true));
      const mine = await fill();
      await put('contacts', { ...OWNER, phone: 'Zaverchand 12' }).expect(400);
      const paths = ['contacts', `contacts/${mine.contact}`, 'property', `property/${mine.property}`, 'notes?show=NOTES', 'reminders', 'files', `files/${mine.file}/file`, `files/${mine.photo}/small`, 'export'];
      for (const who of [await make('CUSTOMER', 'Kiran Joshi'), await make('STAFF', 'Support'), admin]) for (const path of paths) expect((await d(path, who)).status, path).toBe(403);
      for (const path of paths) expect((await request(app.getHttpServer()).get(`/api/v1/broker/diary/${path}`)).status, path).toBe(401);
      for (const path of [`admin/members/${broker.id}`, 'admin/members?q=Zaverchand', 'admin/members?q=9825011111', 'admin/audit', 'admin/listings', 'admin/listings?q=Kalwa']) expect(JSON.stringify((await get(path, admin)).body), path).not.toMatch(SECRET);
      expect(JSON.stringify((await get('site/properties')).body)).not.toMatch(SECRET);
      for (const [table, column] of [['audit_logs', 'actor_user_id'], ['idempotency_keys', 'user_id']]) expect(JSON.stringify((await db.query(`SELECT * FROM ${table} WHERE ${column} = $1`, [broker.id])).rows)).not.toMatch(SECRET);
      vi.restoreAllMocks();
      expect(said.join('')).not.toMatch(SECRET);
    });

    it('the database itself gives it to nobody else, takes nothing from others, and holds not one readable word', async () => {
      const mine = await fill();
      const tester = (await db.query(`SELECT id FROM users WHERE is_test AND role = 'BROKER' LIMIT 1`)).rows[0] as Person;
      const run = app.get(DatabaseService);
      const read = (actor: DbActor) =>
        run.run(actor, async (x) => [await x.brokerContact.count({ where: { id: mine.contact } }), await x.brokerProperty.count({ where: { id: mine.property } }), await x.brokerNote.count({ where: { id: mine.note } }), await x.brokerFile.count({ where: { id: { in: [mine.photo, mine.file] } } })]);
      expect(await read(as(broker, 'BROKER'))).toEqual([1, 1, 1, 2]);
      const nobody = [as(other, 'BROKER'), as(tester, 'BROKER'), { ...as(admin, 'SUPER_ADMIN'), tests: true } as DbActor, as(await make('STAFF'), 'STAFF'), as(await make('CUSTOMER'), 'CUSTOMER'), as(admin, 'SUPER_ADMIN'), { kind: 'system', reason: 'test' } as DbActor, { kind: 'visitor' } as DbActor];
      for (const actor of nobody) expect(await read(actor)).toEqual([0, 0, 0, 0]);
      const wrong = (work: Parameters<typeof run.run>[1], actor = as(other, 'BROKER')) => expect(run.run(actor, work)).rejects.toThrow();
      await wrong((x) => x.brokerContact.create({ data: { brokerId: broker.id, kind: 'OWNER', nameEncrypted: 'x' } }));
      await wrong((x) => x.brokerNote.create({ data: { brokerId: other.id, textEncrypted: 'x', contactId: mine.contact } }));
      await wrong((x) => x.brokerNote.create({ data: { brokerId: other.id, textEncrypted: 'x', propertyId: mine.property } }));
      await wrong((x) => x.brokerFile.create({ data: { brokerId: other.id, kind: 'PHOTO', bytes: 1, propertyId: mine.property } }));
      await wrong((x) => x.brokerProperty.create({ data: { brokerId: other.id, purpose: 'SELL', typeId: FLAT, detailsEncrypted: 'x', contactId: mine.contact } }));
      // Only the server itself may clean up, and only it sees which files have to go.
      await wrong((x) => x.$executeRaw`SELECT diary_sweep(now())`);
      await wrong((x) => x.$executeRaw`SELECT diary_sweep(now())`, as(admin, 'SUPER_ADMIN'));
      for (const table of ['broker_contacts', 'broker_properties', 'broker_notes', 'broker_files']) {
        const { rows } = await db.query(`SELECT * FROM ${table} WHERE broker_id = $1`, [broker.id]);
        expect(rows.length).toBeGreaterThan(0);
        expect(JSON.stringify(rows), table).not.toMatch(SECRET);
        expect(JSON.stringify(rows), table).not.toContain('4500000');
      }
    });

    it('files lie encrypted in the storage, one can not be put in the place of another, and nothing keeps them on the way', async () => {
      const { photo, file } = await fill();
      const at = (id: string) => [...storage.files.entries()].filter(([key]) => key.startsWith(`diary/${id}/`));
      expect(at(photo).map(([key]) => key.split('/')[2]).sort()).toEqual(['big', 'small']);
      for (const [, stored] of [...at(photo), ...at(file)]) {
        expect(stored.type).toBe('application/octet-stream');
        expect(stored.body.toString('latin1')).not.toMatch(/%PDF|RIFF|WEBP|secret paper/);
      }
      const paper = await bytes(`/api/v1/broker/diary/files/${file}/file`).expect(200);
      expect(paper.body).toEqual(PDF);
      expect(paper.headers).toMatchObject({ 'content-type': 'application/pdf', 'cache-control': 'private, no-store' });
      const seen = await bytes(`/api/v1/broker/diary/files/${photo}/big`).expect(200);
      const about = await sharp(seen.body).metadata();
      expect(about).toMatchObject({ format: 'webp', width: 900, height: 600 });
      expect(about.exif).toBeUndefined();
      // The door of the public files does not know them.
      expect((await request(app.getHttpServer()).get(`/api/v1/files/${photo}/big?until=99999999999&sig=x`)).status).toBe(403);
      const [bigKey, smallKey] = [`diary/${photo}/big`, `diary/${photo}/small`];
      storage.files.set(bigKey, storage.files.get(smallKey)!);
      expect((await d(`files/${photo}/big`).expect(404)).body.code).toBe('FILE_GONE');
    });
  });

  describe('Contacts', () => {
    it('written, found by name and number, changed, taken away and brought back with their notes', async () => {
      const id = await add('contacts', OWNER);
      await add('contacts', { kind: 'CLIENT', name: 'Plot 12 Ramesh', phone: null });
      expect(await list('contacts')).toMatchObject({ total: 2, items: [{ name: 'Plot 12 Ramesh', phone: null }, { id, ...OWNER }] });
      for (const q of ['zav', 'mala', '98250', '+91 98250 11111', '1111']) expect((await list(`contacts?q=${encodeURIComponent(q)}`)).items.map((c: { id: string }) => c.id), q).toEqual([id]);
      expect(await list('contacts?kind=OWNER')).toMatchObject({ total: 1 });
      expect(await list('contacts?q=...')).toMatchObject({ total: 0 });
      expect((await put('contacts', { ...OWNER, name: 'Again' }).expect(200)).body).toEqual({ id, known: true });
      const note = await add('notes', { ...NOTE, contactId: id });
      await put(`contacts/${id}`, { ...OWNER, kind: 'BROKER', name: 'Zaver Bhai' }).expect(204);
      expect(await list(`contacts/${id}`)).toMatchObject({ kind: 'BROKER', name: 'Zaver Bhai', notes: [{ id: note, text: NOTE.text, contact: { id } }] });
      await put(`contacts/${id}/remove`).expect(204);
      expect((await d(`contacts/${id}`).expect(404)).body.code).toBe('DIARY_GONE');
      expect(await list('notes?show=NOTES')).toMatchObject({ total: 0 });
      await put(`contacts/${id}/restore`).expect(204);
      expect(await list('notes?show=NOTES')).toMatchObject({ total: 1, items: [{ contact: { name: 'Zaver Bhai' } }] });
    });

    it('from a phone or Excel: what is new comes in, whose number is there stays as it is; a wrong line refuses the whole', async () => {
      await add('contacts', OWNER);
      const people = [{ name: 'Somebody else', phone: OWNER.phone }, { name: 'Raju', phone: '9825022222' }, { name: 'Raju shop', phone: '9825022222' }, { name: 'Without number', phone: null }];
      expect((await put('contacts/import', { kind: 'CLIENT', people }).expect(200)).body).toEqual({ added: 2, known: 2 });
      expect((await list('contacts')).items.map((c: { name: string }) => c.name).sort()).toEqual([OWNER.name, 'Raju', 'Without number'].sort());
      for (const wrong of [[], [{ name: '', phone: null }], [{ name: 'Raju', phone: '12345' }], Array.from({ length: 201 }, () => ({ name: 'x', phone: null }))]) await put('contacts/import', { kind: 'CLIENT', people: wrong }).expect(400);
      // Twice at the same moment: nobody stands there twice.
      const both = await Promise.all([1, 2].map(() => put('contacts/import', { kind: 'CLIENT', people: [{ name: 'Same time', phone: '9825033333' }] })));
      expect(both.map((r) => r.body.added).sort()).toEqual([0, 1]);
    });
  });

  describe('Property', () => {
    it('kept with photos and its owner, found by place, on no list of properties, changed and brought back', async () => {
      const id = await add('property', { ...HOME, owner: { name: OWNER.name, phone: OWNER.phone } });
      const one = await list(`property/${id}`);
      expect(one).toMatchObject({ purpose: 'SELL', typeId: FLAT, place: HOME.place, address: HOME.address, price: 4_500_000, size: 1200, unit: 'SQFT', bhk: 3, note: HOME.note, owner: OWNER, photos: [], cover: null });
      expect(await list(`contacts/${one.owner.id}`)).toMatchObject({ properties: [{ id, place: HOME.place }] });
      // The same owner again: not a second contact.
      await add('property', { ...HOME, place: 'Moti Baug', address: null, purpose: 'RENT', owner: { name: OWNER.name, phone: OWNER.phone } });
      expect(await list('contacts')).toMatchObject({ total: 1 });
      const [first, second] = [(await send(`property/${id}/photos`, picture).expect(200)).body.id, (await send(`property/${id}/photos`, picture).expect(200)).body.id];
      const small = `/api/v1/broker/diary/files/${first}/small`;
      expect(await list(`property/${id}`)).toMatchObject({ cover: small, photos: [{ id: first, small }, { id: second }] });
      expect(await list('files')).toMatchObject({ total: 0 });
      for (const q of ['kalwa', 'ratnasagar']) expect(await list(`property?q=${q}`)).toMatchObject({ total: 1, items: [{ id, cover: small }] });
      expect(await list('property?purpose=RENT')).toMatchObject({ total: 1, items: [{ place: 'Moti Baug' }] });
      expect((await get('my-listings').expect(200)).body.total).toBe(0);
      await put(`property/${id}`, { ...HOME, price: null, size: null, unit: null, bhk: null, note: null, address: null }).expect(204);
      expect(await list(`property/${id}`)).toMatchObject({ price: null, note: null, owner: null });
      await put(`property/${id}/remove`).expect(204);
      await d(`property/${id}`).expect(404);
      expect((await d(`files/${first}/small`).expect(404)).body.code).toBe('DIARY_GONE');
      await put(`property/${id}/restore`).expect(204);
      expect(await list(`property/${id}`)).toMatchObject({ photos: [{ id: first }, { id: second }] });
    });

    it('a plot is not given on rent, a type has to be there, wrong answers are refused', async () => {
      expect((await put('property', { ...HOME, typeId: PLOT, purpose: 'RENT' }).expect(409)).body.code).toBe('LISTING_NOT_ON_RENT');
      expect((await put('property', { ...HOME, typeId: randomUUID() }).expect(409)).body.code).toBe('LIST_ENTRY_GONE');
      for (const wrong of [{ place: '' }, { price: -1 }, { unit: 'MILE' }, { bhk: 99 }, { note: 'x'.repeat(1001) }, { owner: { name: '', phone: null } }, { extra: 1 }]) await put('property', { ...HOME, ...wrong }).expect(400);
    });
  });

  describe('Notes and reminders', () => {
    it('stand in their list, remind on their day, are ticked off and opened again', async () => {
      const plain = await add('notes', NOTE);
      const late = await add('notes', { ...NOTE, text: 'Late one', remindAt: on(1) });
      const soon = await add('notes', { ...NOTE, text: 'Soon', remindAt: on(2) });
      await db.query(`UPDATE broker_notes SET remind_at = now() - interval '2 hours' WHERE id = $1`, [late]);
      expect((await list('reminders')).map((n: { id: string }) => n.id)).toEqual([late, soon]);
      expect(await list('notes?show=NOTES')).toMatchObject({ total: 1, items: [{ id: plain, text: NOTE.text, contact: null, property: null }] });
      expect((await get('broker/customers/number').expect(200)).body).toEqual({ today: 0, notes: 1 });
      expect((await get('broker/customers/day').expect(200)).body.notes).toMatchObject([{ id: late, text: 'Late one' }]);
      // Other words: the time that is over stays; another time: open again.
      await put(`notes/${late}`, { text: 'Late, changed' }).expect(204);
      expect((await list('reminders'))[0]).toMatchObject({ id: late, text: 'Late, changed' });
      await put(`notes/${late}/done`, { done: true }).expect(204);
      expect(await list('notes?show=DONE')).toMatchObject({ total: 1, items: [{ id: late }] });
      expect((await get('broker/customers/number').expect(200)).body.notes).toBe(0);
      await put(`notes/${late}`, { text: 'Again', remindAt: on(3) }).expect(204);
      expect((await list('reminders')).map((n: { id: string }) => n.id)).toEqual([soon, late]);
      await put(`notes/${soon}`, { text: 'Soon', remindAt: null }).expect(204);
      expect(await list('notes?show=NOTES')).toMatchObject({ total: 2 });
      await put(`notes/${plain}/remove`).expect(204);
      expect(await list('notes?show=NOTES')).toMatchObject({ total: 1 });
      await put(`notes/${plain}/restore`).expect(204);
      expect(await list('notes?show=NOTES')).toMatchObject({ total: 2 });
      for (const wrong of [{ text: '' }, { text: 'x'.repeat(1001) }, { remindAt: '2020-01-01T05:30:00.000Z' }, { remindAt: '' }, { contactId: randomUUID(), propertyId: randomUUID() }]) await put('notes', { ...NOTE, ...wrong }).expect(400);
    });
  });

  describe('Files, Excel and the end', () => {
    it('only a real photo or PDF, with a name to find it by; what was deleted leaves database and storage after "Undo"', async () => {
      expect((await send('files?kind=PDF', Buffer.from('MZ program')).expect(422)).body.code).toBe('FILE_NOT_PDF');
      expect((await send('files?kind=PHOTO', PDF).expect(422)).body.code).toBe('FILE_NOT_PHOTO');
      await send('files?kind=VIDEO', PDF).expect(400);
      const { contact, property, photo, file } = await fill();
      expect(await list('files?q=aadh')).toMatchObject({ total: 1, items: [{ id: file, kind: 'PDF', name: 'Aadhaar of owner', bytes: PDF.length, small: null }] });
      expect(await list('files?kind=PHOTO')).toMatchObject({ total: 0 });
      const keys = () => [...storage.files.keys()].filter((key) => key.includes(photo) || key.includes(file)).length;
      await put(`files/${file}/remove`).expect(204);
      await put(`property/${property}/remove`).expect(204);
      await put(`contacts/${contact}/remove`).expect(204);
      await app.get(GoneFilesService).takeOld();
      expect(keys()).toBe(3);
      for (const table of ['broker_files', 'broker_properties', 'broker_contacts']) await db.query(`UPDATE ${table} SET deleted_at = now() - interval '11 minutes' WHERE broker_id = $1 AND deleted_at IS NOT NULL`, [broker.id]);
      await put(`files/${file}/restore`).expect(404);
      // The storage does not answer: nothing is forgotten, the next time takes it.
      storage.broken = 500;
      await app.get(GoneFilesService).takeOld();
      storage.broken = null;
      expect(keys()).toBe(3);
      await app.get(GoneFilesService).takeOld();
      expect(keys()).toBe(0);
      for (const table of ['broker_files', 'broker_properties', 'broker_contacts', 'broker_notes']) expect((await db.query(`SELECT count(*)::int AS n FROM ${table} WHERE broker_id = $1`, [broker.id])).rows[0].n, table).toBe(0);
      expect((await db.query('SELECT count(*)::int AS n FROM gone_files WHERE id = ANY($1)', [[photo, file]])).rows[0].n).toBe(0);
    });

    it('all of it for his Excel file; that he took it is written down, not what was in it', async () => {
      const { contact } = await fill();
      const all = await list('export');
      expect(all).toMatchObject({ contacts: [{ id: contact, ...OWNER }], properties: [{ place: HOME.place, address: HOME.address, owner: OWNER.name, type: { en: 'Flat' } }], notes: [{ text: NOTE.text, contact: { name: OWNER.name } }], files: [{ name: 'Aadhaar of owner', kind: 'PDF' }] });
      expect((await db.query(`SELECT count(*)::int AS n FROM audit_logs WHERE actor_user_id = $1 AND action = 'broker.diary_export'`, [broker.id])).rows[0].n).toBe(1);
    });

    it('two accounts of one broker are made one: the diary goes along, files too', async () => {
      const { contact, property, file } = await fill();
      await post(`admin/members/${other.id}/merge`, admin, { otherId: broker.id, reason: 'The same person' }).expect(204);
      expect(await list(`contacts/${contact}`, other)).toMatchObject({ ...OWNER, notes: [{ text: NOTE.text }], properties: [{ id: property }] });
      await bytes(`/api/v1/broker/diary/files/${file}/file`, other).expect(200);
    });

    it('a page of 50 asks the database as often as a page of 10 (no N+1)', async () => {
      await put('contacts/import', { kind: 'CLIENT', people: Array.from({ length: 15 }, (_, i) => ({ name: `Person ${i}`, phone: null })) }).expect(200);
      const contact = await add('contacts', OWNER);
      await Promise.all(Array.from({ length: 15 }, async (_, i) => [await add('property', { ...HOME, contactId: contact }), await add('notes', { ...NOTE, contactId: i % 2 ? contact : null })]));
      const spy = vi.spyOn(pg.Client.prototype, 'query');
      const count = async (path: string) => {
        const before = spy.mock.calls.length;
        await d(path).expect(200);
        return spy.mock.calls.length - before;
      };
      for (const path of ['contacts?', 'property?', 'notes?show=NOTES&', 'files?']) {
        await count(`${path}limit=10`);
        expect(await count(`${path}limit=50`), path).toBe(await count(`${path}limit=10`));
      }
    });
  });
});
