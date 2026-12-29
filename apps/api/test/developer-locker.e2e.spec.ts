import 'reflect-metadata';
import { randomInt, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOCKER, STAFF_RIGHTS } from '@aangan/validation';
import { createApp } from '../src/bootstrap.js';
import { encryptText, keyedHash } from '../src/common/crypto.js';
import { type DbActor, DatabaseService } from '../src/database/database.service.js';
import { GoneFilesService } from '../src/listings/gone-files.service.js';
import { FAKE_STORAGE_KEY, FakeStorage } from './fake-storage.js';
import { memberWithSessions, staffWith } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>> & { phone: string };
type Role = 'DEVELOPER' | 'BUILDER' | 'BROKER' | 'CUSTOMER' | 'VENDOR' | 'STAFF' | 'SUPER_ADMIN';
const PDF = Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << >>\nsurvey paper of Khamdhrol\n%%EOF');
const PAPER = /survey paper|Khamdhrol 7-12/;

// The papers of a project (P3 Document locker "only admin-verified", V5-24; Phase 7.6): the tests that everybody else gets nothing come first.
describe('Document locker of a project (e2e)', () => {
  const storage = new FakeStorage();
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let admin: Person;
  let mine: Person;
  let other: Person;
  let buyer: Person;
  let id: string;
  let file: string;
  let picture: Buffer;

  const get = (path: string, who?: Person) => request(app.getHttpServer()).get(`/api/v1/${path}`).set('Cookie', who?.cookies[0] ?? '');
  const post = (path: string, who: Person = mine, body: object = {}) => request(app.getHttpServer()).post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
  const send = (query: string, body: Buffer = PDF, who = mine, project = id) => request(app.getHttpServer()).post(`/api/v1/developer/projects/${project}/locker?${query}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).set('Content-Type', 'application/octet-stream').send(body);
  const bytes = (url: string, who?: Person) =>
    request(app.getHttpServer()).get(url).set('Cookie', who?.cookies[0] ?? '').buffer(true).parse((res, done) => {
      const parts: Buffer[] = [];
      res.on('data', (c: Buffer) => parts.push(c));
      res.on('end', () => done(null, Buffer.concat(parts)));
    });
  const make = async (role: Role = 'DEVELOPER', name = 'Jayesh Vora'): Promise<Person> => {
    const who = await memberWithSessions(db, secret, { role, name });
    const phone = `+9198${String(randomInt(100_000_000)).padStart(8, '0')}`;
    await db.query(`UPDATE users SET city = 'Junagadh', phone_encrypted = $2, phone_hash = $3 WHERE id = $1`, [who.id, encryptText(secret, 'phone', phone), keyedHash(secret, 'phone', phone)]);
    return { ...who, phone };
  };
  const project = async (who: Person): Promise<string> => {
    await post('builder/company', who, { name: 'Sorath Township', since: 2008, about: null, address: null }).expect(204);
    const made = (await post('builder/projects', who, { name: 'Gir Greens', stage: 'READY', readyBy: null, type: 'TOWNSHIP', kinds: ['PLOT'] }).expect(200)).body.id as string;
    await post(`builder/projects/${made}/save`, who, { areaText: 'Bhavnath' }).expect(204);
    await post(`builder/projects/${made}/send`, who).expect(204);
    await post(`admin/projects/${made}/approve`, admin).expect(204);
    return made;
  };
  const ask = (who = buyer, project = id) => post(`locker/projects/${project}/ask`, who);
  const mineOf = async (who = buyer) => (await get(`locker/projects/${id}`, who).expect(200)).body.door;
  const say = (door: string, step: string, who = mine) => post(`${who === admin ? 'admin/locker' : 'developer/locker'}/doors/${door}/${step}`, who);
  const link = async (who = buyer) => (await get(`locker/files/${file}/link`, who).expect(200)).body.url as string;
  const opened = async (who = buyer): Promise<string> => {
    await ask(who).expect(204);
    const { id: door } = await mineOf(who);
    await say(door, 'yes').expect(204);
    await say(door, 'open', admin).expect(204);
    return door;
  };
  const fresh = () => db.query('UPDATE sessions SET two_factor_verified_at = now() WHERE user_id = $1', [admin.id]);
  const looksOf = async () => (await db.query('SELECT user_id, paper, door_id FROM locker_looks WHERE project_id = $1 ORDER BY id', [id])).rows;
  const as = (who: { id: string }, role: Role) => ({ kind: 'member', userId: who.id, role }) as DbActor;
  const staffWithAll = async (): Promise<Person> => {
    const staff = await make('STAFF', 'Support');
    const { rows: [role] } = await db.query('INSERT INTO staff_roles (id, name, scope, rights) VALUES ($1, $2, $3, $4) RETURNING id', [randomUUID(), `All ${randomUUID().slice(0, 8)}`, 'ALL', STAFF_RIGHTS]);
    await db.query('UPDATE users SET staff_role_id = $2 WHERE id = $1', [staff.id, role.id]);
    return staff;
  };

  beforeAll(async () => {
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000', S3_ENDPOINT: await storage.start(), S3_REGION: 'ap-south-1', S3_ACCESS_KEY_ID: FAKE_STORAGE_KEY, S3_SECRET_ACCESS_KEY: 'test-only' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    admin = await make('SUPER_ADMIN', 'Aangan');
    picture = await sharp({ create: { width: 900, height: 600, channels: 3, background: '#7a9a6a' } }).withExif({ IFD0: { Copyright: 'Khamdhrol 7-12' } }).jpeg().toBuffer();
  });
  beforeEach(async () => {
    [mine, other, buyer] = [await make(), await make('DEVELOPER', 'Other Developer'), await make('CUSTOMER', 'Kiran Joshi')];
    await fresh();
    [id] = [await project(mine), await project(other)];
    file = (await send('paper=LAND712&kind=PDF').expect(200)).body.id;
  });
  afterEach(() => vi.restoreAllMocks());
  afterAll(async () => {
    await db.end();
    await app.close();
    await storage.stop();
  });

  describe('Staff with "verify.documents" (Phase 9.8)', () => {
    it('sees which projects have papers and opens one with a reason: written in the change log and in the list of the developer; without the right nothing', async () => {
      const [checker, without] = (await Promise.all([staffWith(db, secret, ['verify.documents'], 'Officer Hina', 'ALL'), staffWith(db, secret, ['verify.rera', 'members.view'], 'Agent', 'ALL')])).map((who) => ({ ...who, phone: '' })) as [Person, Person];
      const shelf = (await get(`admin/papers?limit=100`, checker).expect(200)).body;
      expect(shelf.items.find((s: { id: string }) => s.id === id)).toMatchObject({ papers: ['LAND712'] });
      expect((await get(`admin/papers?q=${encodeURIComponent('no such project')}`, checker).expect(200)).body).toMatchObject({ items: [], total: 0 });
      const one = (await get(`admin/papers/${id}`, checker).expect(200)).body;
      expect(one.files.map((f: { id: string }) => f.id)).toEqual([file]);
      const before = (await looksOf()).length;
      await post(`admin/papers/files/${file}/look`, checker, {}).expect(400);
      const { url } = (await post(`admin/papers/files/${file}/look`, checker, { reason: 'The number of the survey is not clear' }).expect(200)).body;
      const opened = await bytes(url, checker);
      expect([opened.status, opened.body.toString('latin1').includes('%PDF')]).toEqual([200, true]);
      expect((await looksOf()).length).toBe(before + 1);
      expect((await get(`developer/projects/${id}/locker/looks`, mine).expect(200)).body.items[0]).toMatchObject({ name: null, paper: 'LAND712' });
      expect((await db.query(`SELECT actor_role, details FROM audit_logs WHERE entity_id = $1 AND action = 'locker.look'`, [id])).rows).toMatchObject([{ actor_role: 'STAFF', details: { paper: 'LAND712', reason: 'The number of the survey is not clear' } }]);
      // The link is his alone.
      expect((await bytes(url, without)).status).toBe(403);
      for (const path of ['admin/papers', `admin/papers/${id}`]) await get(path, without).expect(403);
      await post(`admin/papers/files/${file}/look`, without, { reason: 'Only to look at it' }).expect(403);
    });
  });

  describe('Nobody else sees a paper', () => {
    it('another developer, a builder, a broker, a customer, a vendor, staff with every right and a visitor get no file, no list and no link', async () => {
      const staff = await staffWithAll();
      const others = [other, await make('BUILDER'), await make('BROKER'), buyer, await make('VENDOR'), staff];
      const own = await link(mine);
      const { until, sig } = Object.fromEntries(new URL(own, 'http://x').searchParams) as { until: string; sig: string };
      for (const who of others) {
        const no = who === staff ? 403 : 404;
        expect((await get(`locker/files/${file}/link`, who)).status).toBe(no);
        const copied = await bytes(own, who);
        // Staff with the right get only a link of their own, with a reason.
        expect(copied.status).toBe(404);
        expect(copied.body.toString('latin1')).not.toMatch(PAPER);
        for (const path of ['', '/doors', '/looks']) expect((await get(`developer/projects/${id}/locker${path}`, who)).status, path).toBe(who === other ? 404 : 403);
        for (const path of ['admin/locker', `admin/locker/projects/${id}/files`, `admin/locker/projects/${id}/looks`]) expect((await get(path, who)).status, path).toBe(403);
        expect((await post(`developer/locker/files/${file}/remove`, who)).status).toBe(who === other ? 404 : 403);
        expect((await post(`developer/locker/files/${file}/restore`, who)).status).toBe(who === other ? 404 : 403);
        expect((await send('paper=NA&kind=PDF', PDF, who)).status).toBe(who === other ? 404 : 403);
      }
      for (const path of [`locker/files/${file}/link`, `locker/open/${file}?until=${until}&sig=${sig}`, 'locker', `locker/projects/${id}`, 'admin/locker', `developer/projects/${id}/locker`]) await get(path).expect(401);
      expect(await looksOf()).toEqual([]);
      // Everybody only hears that the paper is there.
      const page = (await get(`site/projects/${id}`).expect(200)).body;
      expect(page.papers).toEqual(['LAND712']);
      expect(JSON.stringify(page)).not.toContain(file);
      expect(JSON.stringify((await get('site/projects').expect(200)).body)).not.toContain(file);
    });

    it('the database itself gives file, request and look to nobody else, also not to the server; and takes no step out of order', async () => {
      await ask().expect(204);
      const door = (await mineOf()).id as string;
      const run = app.get(DatabaseService);
      const count = (actor: DbActor) => run.run(actor, async (x) => [await x.lockerFile.count({ where: { projectId: id } }), await x.lockerDoor.count({ where: { projectId: id } }), await x.lockerLook.count({ where: { projectId: id } })]);
      expect(await count(as(mine, 'DEVELOPER'))).toEqual([1, 1, 0]);
      expect(await count(as(admin, 'SUPER_ADMIN'))).toEqual([1, 1, 0]);
      expect(await count(as(buyer, 'CUSTOMER'))).toEqual([0, 1, 0]);
      const nobody: DbActor[] = [as(other, 'DEVELOPER'), { kind: 'system', reason: 'test' }, { kind: 'visitor' }];
      for (const role of ['BUILDER', 'BROKER', 'CUSTOMER', 'VENDOR', 'STAFF'] as const) nobody.push(as(await make(role), role));
      for (const actor of nobody) expect(await count(actor)).toEqual([0, 0, 0]);
      const set = (actor: DbActor, state: string) => run.run(actor, (x) => x.lockerDoor.updateMany({ where: { id: door }, data: { state, endsAt: new Date(Date.now() + 1000 * 60) } }));
      const refused = async (actor: DbActor, state: string) => expect(await set(actor, state).then((r) => r.count, () => 0), `${JSON.stringify(actor)} ${state}`).toBe(0);
      for (const actor of [as(buyer, 'CUSTOMER'), as(admin, 'SUPER_ADMIN'), { kind: 'system', reason: 'test' } as DbActor]) for (const state of ['AGREED', 'OPEN']) await refused(actor, state);
      await refused(as(mine, 'DEVELOPER'), 'OPEN');
      expect((await set(as(mine, 'DEVELOPER'), 'AGREED')).count).toBe(1);
      for (const actor of [as(buyer, 'CUSTOMER'), as(mine, 'DEVELOPER')]) await refused(actor, 'OPEN');
      expect(await run.run(as(buyer, 'CUSTOMER'), (x) => x.lockerDoor.create({ data: { projectId: id, userId: buyer.id, state: 'OPEN' } })).then(() => 1, () => 0)).toBe(0);
      expect(await run.run(as(other, 'DEVELOPER'), (x) => x.lockerDoor.create({ data: { projectId: id, userId: buyer.id } })).then(() => 1, () => 0)).toBe(0);
    });

    it('it opens only after the yes of the developer AND the check of Super Admin, for some days, only in the login it was made for; every look is written down', async () => {
      const said: string[] = [];
      for (const out of ['stdout', 'stderr'] as const) vi.spyOn(process[out], 'write').mockImplementation((text) => (said.push(String(text)), true));
      const shut = async () => {
        await get(`locker/files/${file}/link`, buyer).expect(404);
        expect((await mineOf())?.files ?? []).toEqual([]);
      };
      await shut();
      await ask().expect(204);
      await shut();
      const { id: door, state } = await mineOf();
      expect(state).toBe('ASKED');
      // Super Admin cannot open before the developer said yes.
      expect((await say(door, 'open', admin).expect(409)).body.code).toBe('LOCKER_CHANGED');
      expect((await say(door, 'yes', other).expect(404)).body.code).toBe('LOCKER_GONE');
      await say(door, 'yes').expect(204);
      await shut();
      // Only with the authenticator code.
      await db.query(`UPDATE sessions SET two_factor_verified_at = now() - interval '1 day' WHERE user_id = $1`, [admin.id]);
      expect((await say(door, 'open', admin).expect(403)).body.code).toBe('TWO_FACTOR_REQUIRED');
      await fresh();
      await say(door, 'open', admin).expect(204);
      const open = await mineOf();
      expect(open).toMatchObject({ state: 'OPEN', project: { id, name: 'Gir Greens' }, files: [{ id: file, paper: 'LAND712', kind: 'PDF', bytes: PDF.length }] });
      expect(Math.round((Date.parse(open.endsAt) - Date.now()) / 86_400_000)).toBe(LOCKER.days);
      const url = await link();
      const seen = await bytes(url, buyer).expect(200);
      expect(seen.body).toEqual(PDF);
      expect(seen.headers['cache-control']).toBe('private, no-store');
      expect(await looksOf()).toEqual([{ user_id: buyer.id, paper: 'LAND712', door_id: door }]);
      // The same link for anybody else, changed, or later: nothing.
      const wrong = await make('CUSTOMER');
      expect((await bytes(url, wrong)).status).toBe(404);
      expect((await bytes(url, mine)).status).toBe(404);
      expect((await bytes(url)).status).toBe(401);
      expect((await bytes(url.replace(/until=(\d+)/, (_, n) => `until=${Number(n) + 60}`), buyer)).status).toBe(404);
      await get(`locker/open/${file}`, buyer).expect(400);
      vi.spyOn(Date, 'now').mockReturnValue(Date.now() + (LOCKER.minutes * 60 + 1) * 1000);
      expect((await bytes(url, buyer)).status).toBe(404);
      vi.mocked(Date.now).mockRestore();
      expect(await looksOf()).toHaveLength(1);
      // The time is over: shut by itself.
      await db.query('ALTER TABLE locker_doors DISABLE TRIGGER USER');
      await db.query(`UPDATE locker_doors SET ends_at = now() - interval '1 minute' WHERE id = $1`, [door]);
      await db.query('ALTER TABLE locker_doors ENABLE TRIGGER USER');
      expect((await mineOf()).state).toBe('OVER');
      await shut();
      expect((await bytes(url, buyer)).status).toBe(404);
      // He may ask again; the old one stays written down.
      await ask().expect(204);
      expect((await mineOf()).state).toBe('ASKED');
      vi.restoreAllMocks();
      expect(said.join('')).not.toMatch(PAPER);
      expect((await db.query(`SELECT action FROM audit_logs WHERE actor_user_id = $1 AND entity_id = $2 AND action LIKE 'locker.%'`, [admin.id, id])).rows).toEqual([{ action: 'locker.open' }]);
    });

    it.each(['the developer', 'Super Admin', 'he himself'])('%s takes it back: also a link that is still good is dead at once', async (by) => {
      const door = await opened();
      const url = await link();
      await bytes(url, buyer).expect(200);
      if (by === 'the developer') await say(door, 'close').expect(204);
      else if (by === 'Super Admin') await say(door, 'close', admin).expect(204);
      else await post(`locker/doors/${door}/close`, buyer).expect(204);
      expect((await bytes(url, buyer)).status).toBe(404);
      await get(`locker/files/${file}/link`, buyer).expect(404);
      expect(await mineOf()).toMatchObject({ state: 'CLOSED', closedBy: { 'the developer': 'DEVELOPER', 'Super Admin': 'AANGAN', 'he himself': 'SELF' }[by], files: [] });
      expect(await looksOf()).toHaveLength(1);
      for (const step of ['yes', 'no', 'close']) expect((await say(door, step).expect(409)).body.code).toBe('LOCKER_CHANGED');
    });

    it('shut too when the project is not up, the account of the developer is not open, or the paper was deleted', async () => {
      await opened();
      const url = await link();
      const dead = async () => expect((await bytes(url, buyer)).status).toBe(404);
      await db.query(`UPDATE users SET status = 'BLOCKED' WHERE id = $1`, [mine.id]);
      await dead();
      await db.query(`UPDATE users SET status = 'ACTIVE' WHERE id = $1`, [mine.id]);
      await bytes(url, buyer).expect(200);
      await post(`developer/locker/files/${file}/remove`).expect(204);
      await dead();
      expect((await get(`site/projects/${id}`).expect(200)).body.papers).toEqual([]);
      await post(`developer/locker/files/${file}/restore`).expect(204);
      await bytes(url, buyer).expect(200);
      await post(`builder/projects/${id}/reopen`).expect(204);
      await dead();
    });

    it('the storage and the database hold no readable paper; a photo loses its place and hidden words', async () => {
      const photo = (await send('paper=TP&kind=PHOTO', picture).expect(200)).body.id as string;
      const stored = [...storage.files.entries()].filter(([key]) => key.includes(file) || key.includes(photo));
      expect(stored).toHaveLength(3);
      for (const [, { body }] of stored) expect(body.toString('latin1')).not.toMatch(/%PDF|RIFF|WEBP|survey paper|Khamdhrol/);
      const url = (await get(`locker/files/${photo}/link`, mine).expect(200)).body.url;
      const seen = await bytes(url, mine).expect(200);
      expect((await sharp(seen.body).metadata()).exif).toBeUndefined();
      // His own look is not written down, that of Super Admin is.
      expect(await looksOf()).toEqual([]);
      await bytes((await get(`locker/files/${photo}/link`, admin).expect(200)).body.url, admin).expect(200);
      expect(await looksOf()).toEqual([{ user_id: admin.id, paper: 'TP', door_id: null }]);
    });
  });

  it('who asked: name and number only for this developer and Super Admin; how often they looked', async () => {
    const door = await opened();
    await bytes(await link(), buyer).expect(200);
    const line = { id: door, state: 'OPEN', name: 'Kiran Joshi', phone: buyer.phone, role: 'CUSTOMER', city: 'Junagadh', looks: 1 };
    expect((await get(`developer/projects/${id}/locker/doors`, mine).expect(200)).body).toMatchObject({ total: 1, items: [line] });
    expect((await get(`developer/projects/${id}/locker/looks`, mine).expect(200)).body).toMatchObject({ total: 1, items: [{ name: 'Kiran Joshi', paper: 'LAND712' }] });
    const admins = (await get('admin/locker?show=OPEN&limit=100', admin).expect(200)).body.items.find((d: { id: string }) => d.id === door);
    expect(admins).toMatchObject({ ...line, userId: buyer.id, project: { id, name: 'Gir Greens' }, company: 'Sorath Township' });
    expect((await get(`admin/locker/projects/${id}/files`, admin).expect(200)).body).toHaveLength(1);
    expect((await get('locker', buyer).expect(200)).body).toMatchObject({ total: 1, items: [{ id: door, project: { name: 'Gir Greens' }, files: [] }] });
    expect(JSON.stringify((await get('locker', buyer)).body)).not.toContain(mine.phone);
  });

  it('asking: once at a time, not for the own project, not without a paper, not by staff, a limit a day; a no stays a no', async () => {
    await ask().expect(204);
    expect((await ask().expect(409)).body.code).toBe('LOCKER_CHANGED');
    const { id: door } = await mineOf();
    await say(door, 'no').expect(204);
    expect(await mineOf()).toMatchObject({ state: 'REFUSED', closedBy: 'DEVELOPER' });
    expect((await say(door, 'open', admin).expect(409)).body.code).toBe('LOCKER_CHANGED');
    expect((await ask(mine).expect(404)).body.code).toBe('LOCKER_GONE');
    await ask(await staffWithAll()).expect(403);
    await ask(admin).expect(403);
    await ask(buyer, randomUUID()).expect(404);
    await post(`developer/locker/files/${file}/remove`).expect(204);
    await ask().expect(404);
    await post(`developer/locker/files/${file}/restore`).expect(204);
    await db.query('ALTER TABLE locker_doors DISABLE TRIGGER USER');
    for (let i = 0; i < LOCKER.asks; i++) await db.query(`INSERT INTO locker_doors (id, project_id, user_id, state) VALUES ($1, $2, $3, 'REFUSED')`, [randomUUID(), id, buyer.id]);
    await db.query('ALTER TABLE locker_doors ENABLE TRIGGER USER');
    expect((await ask().expect(429)).body.code).toBe('LOCKER_DAY_FULL');
  });

  it('Super Admin: waits in the list and in "To do today" only after the yes; refusing works without opening', async () => {
    const waiting = async () => ((await get('admin/locker?limit=100', admin).expect(200)).body.items as { id: string }[]).map((d) => d.id);
    const todo = async () => ((await get('admin/todo?kind=locker&limit=100', admin).expect(200)).body.items as { id: string }[]).map((d) => d.id);
    await ask().expect(204);
    const { id: door } = await mineOf();
    expect([await waiting(), await todo()].flat()).not.toContain(door);
    await say(door, 'yes').expect(204);
    expect(await waiting()).toContain(door);
    expect(await todo()).toContain(door);
    // Named by the dashboard: only this one; "late" only from a day on; the test ones are apart.
    expect((await get(`admin/locker?only=${door}`, admin).expect(200)).body).toMatchObject({ total: 1, items: [{ id: door, agreedAt: expect.any(String) }] });
    expect((await get('admin/locker?late=1&limit=100', admin).expect(200)).body.items.map((d: { id: string }) => d.id)).not.toContain(door);
    expect((await get('admin/locker?show=ALL&test=1&limit=100', admin).expect(200)).body.items.map((d: { id: string }) => d.id)).not.toContain(door);
    expect((await get('enquiries/numbers', buyer).expect(200)).body).toEqual({ in: 0, out: 0, papers: 1, partners: 0, shops: 0 });
    await say(door, 'refuse', admin).expect(204);
    expect(await mineOf()).toMatchObject({ state: 'REFUSED', closedBy: 'AANGAN' });
    expect([await waiting(), await todo()].flat()).not.toContain(door);
  });

  it('only a real PDF or photo, 10 of one paper; what was deleted leaves database and storage after "Undo"', async () => {
    expect((await send('paper=NA&kind=PDF', Buffer.from('MZ program')).expect(422)).body.code).toBe('FILE_NOT_PDF');
    expect((await send('paper=NA&kind=PHOTO', PDF).expect(422)).body.code).toBe('FILE_NOT_PHOTO');
    await send('paper=OTHER&kind=PDF').expect(400);
    for (let i = 1; i < LOCKER.most; i++) await send('paper=LAND712&kind=PDF').expect(200);
    expect((await send('paper=LAND712&kind=PDF').expect(409)).body.code).toBe('FILES_FULL');
    await opened();
    await bytes(await link(), buyer).expect(200);
    await post(`developer/locker/files/${file}/remove`).expect(204);
    await db.query(`UPDATE locker_files SET deleted_at = now() - interval '11 minutes' WHERE id = $1`, [file]);
    await post(`developer/locker/files/${file}/restore`).expect(404);
    await app.get(GoneFilesService).takeOld();
    expect([...storage.files.keys()].filter((key) => key.includes(file))).toEqual([]);
    expect((await db.query('SELECT 1 FROM locker_files WHERE id = $1', [file])).rowCount).toBe(0);
    // Who looked stays written down.
    expect(await looksOf()).toHaveLength(1);
  });

  it('a project of a builder has no locker', async () => {
    const builder = await make('BUILDER');
    const run = app.get(DatabaseService);
    await post('builder/company', builder, { name: 'Shanti Builders', since: 2008, about: null, address: null }).expect(204);
    const made = (await post('builder/projects', builder, { name: 'Shanti Heights', stage: 'READY', readyBy: null, kinds: ['FLAT'] }).expect(200)).body.id as string;
    await send('paper=NA&kind=PDF', PDF, builder, made).expect(403);
    expect(await run.run(as(builder, 'BUILDER'), (x) => x.lockerFile.create({ data: { projectId: made, paper: 'NA', kind: 'PDF', bytes: 1 } })).then(() => 1, () => 0)).toBe(0);
  });

  it('a page of 50 asks the database as often as a page of 10 (no N+1)', async () => {
    const people = await Promise.all(Array.from({ length: 12 }, (_, i) => make('CUSTOMER', `Person ${String.fromCharCode(65 + i)}`)));
    for (const who of people) await opened(who);
    const spy = vi.spyOn(pg.Client.prototype, 'query');
    const count = async (path: string, who: Person) => {
      const before = spy.mock.calls.length;
      await get(path, who).expect(200);
      return spy.mock.calls.slice(before).filter(([q]) => /^\s*(SELECT|WITH)/i.test(typeof q === 'string' ? q : ((q as { text?: string })?.text ?? ''))).length;
    };
    for (const [path, who] of [[`developer/projects/${id}/locker/doors?`, mine], [`developer/projects/${id}/locker/looks?`, mine], ['admin/locker?show=ALL&', admin]] as const) {
      await count(`${path}limit=10`, who);
      expect(await count(`${path}limit=50`, who), path).toBe(await count(`${path}limit=10`, who));
    }
  });
});
