import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { type INestApplication, Logger } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { GOOGLE_FREE } from '../src/map/map.service.js';
import { FAKE_GOOGLE_KEYS, FAKE_OLA_KEY, FakeMaps, fakeMapsEnv } from './fake-maps.js';
import { memberWithSessions } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
const HERE = 'lat=21.5222&lng=70.4579&lang=en';

// The map (owner, 25/12/2026; Phase 3.5b): one service, three companies, Super Admin's switch, the free map when one fails.
describe('Map (e2e)', () => {
  const fake = new FakeMaps();
  let app: INestApplication;
  let db: pg.Client;
  let admin: Person;
  let customer: Person;
  let env: Record<string, string>;
  let alerts: string[];

  const start = async (keys: Record<string, string>) => {
    await app?.close();
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000', ...env, ...keys });
    app = await createApp(config);
    await app.init();
    return config;
  };
  const get = (path: string, who?: Person) => request(app.getHttpServer()).get(path.startsWith('/') ? path : `/api/v1/${path}`).set('Cookie', who?.cookies[0] ?? '');
  const choose = (provider: string, who = admin) => request(app.getHttpServer()).post('/api/v1/admin/map').set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send({ provider, reason: 'Maps of another company' });
  const search = async (q: string, more = '') => (await get(`map/search?q=${encodeURIComponent(q)}&${HERE}${more}`, customer).expect(200)).body;
  const look = async () => (await get('map/look', customer).expect(200)).body;
  const picture = (tiles: string) => tiles.replace('{z}', '12').replace('{x}', '2849').replace('{y}', '1797');
  const ALL = { OLA_MAPS_API_KEY: FAKE_OLA_KEY, GOOGLE_MAPS_BROWSER_KEY: FAKE_GOOGLE_KEYS.browser, GOOGLE_MAPS_SERVER_KEY: FAKE_GOOGLE_KEYS.server };

  beforeAll(async () => {
    env = fakeMapsEnv(await fake.start());
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    const { hashSecret } = testConfig();
    admin = await memberWithSessions(db, hashSecret, { role: 'SUPER_ADMIN' });
    customer = await memberWithSessions(db, hashSecret, { role: 'CUSTOMER' });
  });
  beforeEach(async () => {
    fake.broken = null;
    fake.asked.length = 0;
    alerts = [];
    vi.spyOn(Logger.prototype, 'error').mockImplementation((m: unknown) => void alerts.push(String(m)));
    await db.query(`DELETE FROM platform_settings WHERE key = 'map.provider'`);
    await db.query('DELETE FROM map_searches');
    await db.query('DELETE FROM map_usage');
  });
  afterEach(() => vi.restoreAllMocks());
  afterAll(async () => {
    await db.query(`DELETE FROM platform_settings WHERE key = 'map.provider'`);
    await db.end();
    await app.close();
    await fake.stop();
  });

  it('without a key: the free map, only that one can be chosen; the server starts', async () => {
    await start({});
    expect((await get('admin/map', admin).expect(200)).body).toEqual({ provider: 'free', inUse: 'free', available: ['free'], defaults: { provider: 'free' } });
    expect((await choose('ola').expect(400)).body).toMatchObject({ code: 'MAP_KEY_MISSING', provider: 'ola' });
    expect(await look()).toEqual({ provider: 'free', tiles: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', maxZoom: 19, credits: null, typing: false });
    // Half of Google's two keys is no Google.
    await start({ GOOGLE_MAPS_SERVER_KEY: 'x' });
    expect((await get('admin/map', admin).expect(200)).body.available).toEqual(['free']);
  });

  it('free search: finds road and apartment, the city helps, the same question is asked only once, one after the other', { timeout: 15_000 }, async () => {
    await start({});
    expect(await search('Zanzarda Road', '&city=Junagadh')).toEqual({ provider: 'free', places: [{ name: 'Zanzarda Road', detail: 'Zanzarda, Junagadh, Gujarat', lat: 21.5312, lng: 70.4461 }] });
    expect(fake.asked).toEqual([{ path: '/free/search', agent: 'property-website-map/1.0', query: { q: 'Zanzarda Road, Junagadh', format: 'jsonv2', countrycodes: 'in', limit: '6', viewbox: '70.3079,21.6722,70.6079,21.3722', 'accept-language': 'en' } }]);
    await search('zanzarda road', '&city=Junagadh');
    expect(fake.asked).toHaveLength(1);
    // What was looked for cannot be read in the database.
    expect(JSON.stringify((await db.query('SELECT id FROM map_searches')).rows)).not.toMatch(/zanzarda/i);

    const began = Date.now();
    await Promise.all(['Shantivan', 'Bhavnath'].map((q) => search(q)));
    expect(Date.now() - began).toBeGreaterThan(1_000);
    // Too many at once: told at once, not after a long wait.
    const many = await Promise.all(Array.from({ length: 8 }, (_, i) => get(`map/search?q=Road%20${i}&${HERE}`, customer)));
    expect(many.filter((r) => r.status === 503).map((r) => r.body.code)).toContain('MAP_BUSY');
  });

  it('needs a login; wrong questions are refused; the switch is only for Super Admin with a fresh code', async () => {
    await start(ALL);
    for (const path of ['map/look', `map/search?q=Road&${HERE}`, 'admin/map']) await get(path).expect(401);
    for (const path of ['admin/map', 'admin/map/look?provider=ola', `admin/map/search?provider=ola&q=Road&${HERE}`]) await get(path, customer).expect(403);
    await choose('ola', customer).expect(403);
    for (const bad of ['q=R&lat=21&lng=70&lang=en', 'q=Road&lat=91&lng=70&lang=en', 'q=Road&lang=en', 'q=Road&lat=21&lng=70&lang=xx', `q=Road&${HERE}&provider=ola`]) await get(`map/search?${bad}`, customer).expect(400);
    await db.query(`UPDATE sessions SET two_factor_verified_at = now() - interval '10 minutes' WHERE id = $1`, [admin.sessionIds[0]]);
    expect((await choose('ola').expect(403)).body.code).toBe('TWO_FACTOR_REQUIRED');
    await db.query(`UPDATE sessions SET two_factor_verified_at = now() WHERE id = $1`, [admin.sessionIds[0]]);
    await choose('nobody').expect(400);
  });

  it('Ola: chosen with a line in the change log; places while typing; its key never reaches the browser', async () => {
    await start(ALL);
    await choose('ola').expect(204);
    const lines = (await get('admin/audit?group=settings&limit=20', admin).expect(200)).body.items.filter((r: { by: { id: string } | null }) => r.by?.id === admin.id);
    expect(lines[0]).toMatchObject({ action: 'map.provider.change', facts: [{ what: 'mapProvider', from: 'free', to: 'ola' }] });

    const now = await look();
    expect(now).toMatchObject({ provider: 'ola', typing: true });
    expect(now.tiles).toMatch(/^\/api\/v1\/map\/pictures\/\{z\}\/\{x\}\/\{y\}\?until=\d+&sig=/);
    expect(JSON.stringify(now)).not.toContain(FAKE_OLA_KEY);
    expect((await search('Shantivan')).places).toEqual([{ name: 'Shantivan Apartment', detail: 'Zanzarda Road, Junagadh, Gujarat', lat: 21.5334, lng: 70.4428 }]);

    // A picture: only with the signed address, and only one that exists.
    const png = await get(picture(now.tiles)).expect(200);
    expect(png.headers['content-type']).toBe('image/png');
    expect(png.headers['cache-control']).toBe('private, max-age=86400');
    await get(picture(now.tiles).replace(/sig=.*/, 'sig=x')).expect(403);
    await get(picture(now.tiles).replace(/until=\d+/, 'until=1')).expect(403);
    await get(picture(now.tiles).replace('/2849/', '/4096/')).expect(404);
    expect(JSON.stringify(alerts)).not.toContain(FAKE_OLA_KEY);
  });

  it.each([
    ['its limit is used up', 429, 'limit'],
    ['its key is refused', 401, 'keys'],
  ])('Ola: %s = the free map at once, for everybody, and Super Admin is told', async (_, status, problem) => {
    await start(ALL);
    await choose('ola').expect(204);
    const { tiles } = await look();
    fake.broken = status;
    // The same search is answered by the free map, its own map with it.
    expect(await search('Bhavnath')).toMatchObject({ provider: 'free', places: [{ name: 'Bhavnath Taleti' }] });
    expect(await look()).toMatchObject({ provider: 'free' });
    expect((await get('admin/map', admin).expect(200)).body).toMatchObject({ provider: 'ola', inUse: 'free' });
    expect((await get(picture(tiles)).expect(503)).body.code).toBe('MAP_OFF');
    const told = alerts.filter((a) => a.includes('SUPER ADMIN ALERT: map'));
    expect(told).toHaveLength(1);
    expect(told[0]).toContain(`(${problem}: Ola Maps answered ${status})`);
    expect(told[0]).not.toContain(FAKE_OLA_KEY);
    // Super Admin sees the real answer when he tries it.
    expect((await get(`admin/map/search?provider=ola&q=Road&${HERE}`, admin).expect(503)).body.code).toBe('MAP_OFF');
    // Chosen again = tried again at once.
    fake.broken = null;
    await choose('ola').expect(204);
    expect(await look()).toMatchObject({ provider: 'ola' });
  });

  it('one lost answer is not "down", three are; a phone that gets no pictures may ask for the free map', async () => {
    await start(ALL);
    await choose('ola').expect(204);
    fake.broken = 500;
    await search('Road 1');
    expect(await look()).toMatchObject({ provider: 'ola' });
    await search('Road 2');
    await search('Road 3');
    expect(await look()).toMatchObject({ provider: 'free' });
    fake.broken = null;
    await choose('ola').expect(204);
    expect((await get('map/look?provider=free', customer).expect(200)).body.provider).toBe('free');
    expect((await search('Bhavnath', '&provider=free')).places).toHaveLength(1);
  });

  it('Google: its map with its own search, the key of the search stays with us, and we stop below the free amount', async () => {
    await start(ALL);
    await choose('google').expect(204);
    const now = await look();
    expect(now).toMatchObject({ provider: 'google', typing: false, maxZoom: 21 });
    expect(now.tiles).toContain('/v1/2dtiles/{z}/{x}/{y}?session=session-1&key=');
    expect(now.credits).toContain('north={north}');
    expect(JSON.stringify(now)).not.toContain(FAKE_GOOGLE_KEYS.server);
    expect(await search('Shantivan')).toMatchObject({ provider: 'google', places: [{ name: 'Shantivan Apartment' }] });
    expect((await db.query('SELECT opened, searched FROM map_usage')).rows).toEqual([{ opened: 1, searched: 1 }]);
    // One session for all, two weeks long.
    await look();
    expect(fake.asked.filter((a) => a.path.endsWith('createSession'))).toHaveLength(1);

    await db.query('UPDATE map_usage SET searched = $1', [GOOGLE_FREE.searched]);
    expect(await search('Bhavnath')).toMatchObject({ provider: 'free' });
    expect(await look()).toMatchObject({ provider: 'free' });
  });

  it('Super Admin tries a company before he chooses it', async () => {
    await start(ALL);
    expect((await get('admin/map', admin).expect(200)).body).toMatchObject({ provider: 'free', available: ['ola', 'google', 'free'] });
    expect((await get('admin/map/look?provider=ola', admin).expect(200)).body.provider).toBe('ola');
    expect((await get(`admin/map/search?provider=ola&q=Zanzarda%20Road&${HERE}`, admin).expect(200)).body).toMatchObject({ provider: 'ola', places: [{ name: 'Zanzarda Road' }] });
    expect(await look()).toMatchObject({ provider: 'free' });
  });

  it('only the server itself reads the kept answers and the counter (row-level security)', async () => {
    await db.query(`INSERT INTO map_usage (month, opened, searched) VALUES ('2000-01', 1, 1)`);
    await db.query('BEGIN');
    await db.query('SET LOCAL ROLE aangan_app');
    expect((await db.query('SELECT * FROM map_usage')).rows).toEqual([]);
    expect((await db.query('SELECT * FROM map_searches')).rows).toEqual([]);
    await db.query('ROLLBACK');
  });
});
