import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { LIMITS, POLICY_LOCALES, type PolicySection, type PolicyTexts } from '@aangan/validation';
import { createApp } from '../src/bootstrap.js';
import { publishedOn } from '../src/policy/policy.service.js';
import { livePolicyVersion, memberWithSessions } from './session-helpers.js';
import { testConfig } from './test-config.js';

// Super Admin changes the Terms / Privacy himself (owner, 23 Dec 2026; Phase 2.2a): draft, publish, old versions, agree again.
describe('Terms / Privacy editor (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let config: ReturnType<typeof testConfig>;
  let admin: Awaited<ReturnType<typeof memberWithSessions>>;
  const http = () => request(app.getHttpServer());
  const get = (url: string, cookie = admin.cookies[0] ?? '') => http().get(`/api/v1/${url}`).set('Cookie', cookie);
  const post = (url: string, body: object = {}, cookie = admin.cookies[0] ?? '') => http().post(`/api/v1/${url}`).set('Cookie', cookie).send(body);
  const change = (body: object) => post('admin/policy/draft', { doc: 'terms', change: 'save', index: 0, ...body });
  const side = (heading: string, ...points: string[]) => ({ heading, points });
  const section = (word: string): PolicySection => ({ en: side(`${word} en`, 'One', 'Two'), hi: side(`${word} hi`, 'एक'), gu: side(`${word} gu`, 'એક') });
  const view = async () => (await get('admin/policy').expect(200)).body as { live: { number: number; publishedOn: string; texts: PolicyTexts }; draft: { rev: number; texts: PolicyTexts } | null };

  beforeAll(async () => {
    config = testConfig();
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    admin = await memberWithSessions(db, config.hashSecret, { role: 'SUPER_ADMIN', name: 'Policy Admin' });
  });
  beforeEach(() => db.query('DELETE FROM policy_drafts'));
  afterAll(async () => {
    await db.end();
    await app.close();
  });

  it('version 2 is the locked text, word for word, in all three languages (city filled in)', async () => {
    const html = readFileSync(path.join(__dirname, '../../../design-reference/Panel-UI-LOCKED.dc.html'), 'utf8');
    const line = html.split('\n').find((l) => l.startsWith('const PD = ')) ?? '';
    type Locked = Record<string, Record<'terms' | 'privacy', [string, string[]][]>>;
    const locked = JSON.parse((line.replace('const PD = ', '').split('[S.lang]')[0] ?? '').replaceAll('[CITY]', 'Junagadh')) as Locked;
    const row = (await db.query(`SELECT version, texts FROM policy_versions WHERE number = 2`)).rows[0] as { version: string; texts: PolicyTexts };
    expect(row.version).toBe('2026-12-12');
    for (const doc of ['terms', 'privacy'] as const) {
      for (const l of POLICY_LOCALES) expect(row.texts[doc].map((s) => [s[l].heading, s[l].points])).toEqual(locked[l]?.[doc]);
    }
  });

  it('everybody reads the live text in the own language; other languages are refused', async () => {
    const live = (await view()).live;
    const gu = (await http().get('/api/v1/policy?locale=gu').expect(200)).body;
    expect(gu).toEqual({
      number: live.number,
      version: await livePolicyVersion(db),
      publishedOn: live.publishedOn,
      terms: live.texts.terms.map((s) => s.gu),
      privacy: live.texts.privacy.map((s) => s.gu),
    });
    expect((await http().get('/api/v1/policy').expect(200)).body.terms).toEqual(live.texts.terms.map((s) => s.en));
    await http().get('/api/v1/policy?locale=fr').expect(400);
    expect(publishedOn(new Date('2026-12-22T19:00:00Z'))).toBe('2026-12-23');
  });

  it('draft: save, add, move, remove; the live text does not change; discard throws it away', async () => {
    const before = (await view()).live.texts;
    const one = (await change({ rev: 0, index: 1, section: section('Saved') }).expect(200)).body;
    expect(one.texts.terms[1]).toEqual(section('Saved'));
    const two = (await change({ rev: one.rev, change: 'add', section: section('New') }).expect(200)).body;
    expect(two.rev).toBe(one.rev + 1);
    expect(two.texts.terms).toHaveLength(before.terms.length + 1);
    const last = before.terms.length;
    const three = (await change({ rev: two.rev, change: 'up', index: last }).expect(200)).body;
    expect(three.texts.terms[last - 1]).toEqual(section('New'));
    expect(three.texts.terms[last]).toEqual(before.terms[last - 1]);
    const four = (await change({ rev: three.rev, change: 'down', index: last - 1 }).expect(200)).body;
    expect(four.texts).toEqual(two.texts);
    const five = (await change({ rev: four.rev, doc: 'privacy', change: 'remove', index: 0 }).expect(200)).body;
    expect(five.texts.privacy).toEqual(before.privacy.slice(1));

    const now = await view();
    expect(now.live.texts).toEqual(before);
    expect(now.draft?.texts).toEqual(five.texts);
    expect((await http().get('/api/v1/policy').expect(200)).body.terms).toEqual(before.terms.map((s) => s.en));
    await post('admin/policy/draft/discard').expect(204);
    expect((await view()).draft).toBeNull();
  });

  it('two open screens: the older one is refused; no place to move to is refused', async () => {
    const first = (await change({ rev: 0, section: section('A') }).expect(200)).body;
    expect((await change({ rev: 0, section: section('B') }).expect(409)).body.code).toBe('POLICY_DRAFT_CHANGED');
    const both = await Promise.all(['C', 'D'].map((w) => change({ rev: first.rev, section: section(w) })));
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    const { rev } = (await view()).draft ?? { rev: 0 };
    await change({ rev, change: 'up', index: 0 }).expect(409);
    await change({ rev, change: 'save', index: LIMITS.policySections, section: section('E') }).expect(409);
    await db.query('DELETE FROM policy_drafts');
    const [x, y] = await Promise.all(['X', 'Y'].map((w) => change({ rev: 0, section: section(w) })));
    expect([x?.status, y?.status].sort()).toEqual([200, 409]);
  });

  it('wrong input is refused: no section, too long, unknown fields, untidy text, nothing written', async () => {
    const good = section('Ok');
    const bad: unknown[] = [
      undefined,
      'x',
      { en: good.en, hi: good.hi },
      { ...good, fr: good.en },
      { ...good, en: { ...good.en, html: '<b>' } },
      { ...good, en: side('a'.repeat(LIMITS.policyHeading + 1), 'x') },
      { ...good, en: side('a', 'x'.repeat(LIMITS.policyPoint + 1)) },
      { ...good, en: side('a', ...Array.from({ length: LIMITS.policyPoints + 1 }, () => 'x')) },
      { ...good, en: side('a', ...Array.from({ length: 5 }, () => 'x'.repeat(1400))) },
      { ...good, en: side(' a', 'x') },
      { ...good, en: side('a', '') },
      { ...good, en: { heading: 'a', points: 'x' } },
      { en: side(''), hi: side(''), gu: side('') },
    ];
    for (const s of bad) await change({ rev: 0, section: s }).expect(400);
    await change({ rev: 0, doc: 'other', section: good }).expect(400);
    await change({ rev: 0, change: 'replace', section: good }).expect(400);
    await change({ rev: 0, index: -1, section: good }).expect(400);
    expect((await view()).draft).toBeNull();
  });

  it('publish: fresh code, complete, really changed, and exactly the draft that was shown', async () => {
    const live = (await view()).live;
    const half = (await change({ rev: 0, section: { ...section('Half'), gu: side('') } }).expect(200)).body;
    await db.query(`UPDATE sessions SET two_factor_verified_at = now() - interval '6 minutes' WHERE id = $1`, [admin.sessionIds[0]]);
    expect((await post('admin/policy/publish', { rev: half.rev }).expect(403)).body.code).toBe('TWO_FACTOR_REQUIRED');
    await db.query(`UPDATE sessions SET two_factor_verified_at = now() WHERE id = $1`, [admin.sessionIds[0]]);
    expect((await post('admin/policy/publish', { rev: half.rev }).expect(409)).body.code).toBe('POLICY_NOT_READY');
    // Refused = the draft is still there.
    expect((await view()).draft?.rev).toBe(half.rev);
    expect((await post('admin/policy/publish', { rev: half.rev + 1 }).expect(409)).body.code).toBe('POLICY_DRAFT_CHANGED');
    const same = (await change({ rev: half.rev, section: live.texts.terms[0] }).expect(200)).body;
    expect((await post('admin/policy/publish', { rev: same.rev }).expect(409)).body.code).toBe('POLICY_SAME');
    expect((await view()).live.number).toBe(live.number);
  });

  it('a new version: public at once, members agree again, old version kept, in the audit log', async () => {
    const member = await memberWithSessions(db, config.hashSecret);
    const cookie = member.cookies[0] ?? '';
    const agree = async (policyVersion: string) => (await post('account/consent', { acceptTerms: true, acceptPrivacy: true, policyVersion }, cookie)).status;
    const old = await livePolicyVersion(db);
    expect(await agree(old)).toBe(204);
    expect((await get('account/consent', cookie)).body).toEqual({ current: true, policyVersion: old });

    const before = (await view()).live;
    const word = `Changed ${before.number}`;
    const draft = (await change({ rev: 0, section: section(word) }).expect(200)).body;
    const both = await Promise.all([1, 2].map(() => post('admin/policy/publish', { rev: draft.rev })));
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    const number = before.number + 1;
    expect(both.find((r) => r.status === 200)?.body).toEqual({ number, publishedOn: publishedOn(new Date()) });

    const now = await view();
    expect(now.draft).toBeNull();
    expect(now.live).toMatchObject({ number, texts: draft.texts });
    expect((await http().get('/api/v1/policy?locale=hi').expect(200)).body).toMatchObject({ number, version: `v${number}`, terms: draft.texts.terms.map((s: PolicySection) => s.hi) });

    expect((await get('account/consent', cookie)).body).toEqual({ current: false, policyVersion: `v${number}` });
    expect(await agree(old)).toBe(409);
    expect(await agree(`v${number}`)).toBe(204);
    expect((await get('account/consent', cookie)).body.current).toBe(true);
    const kept = await db.query('SELECT version FROM consents WHERE user_id = $1 ORDER BY id', [member.id]);
    expect(kept.rows.map((r) => r.version).sort()).toEqual([old, old, `v${number}`, `v${number}`].sort());
    // Super Admin publishes for Aangan: not asked to agree to his own text.
    expect((await get('account/consent')).body.current).toBe(true);

    const list = (await get('admin/policy/versions?limit=10').expect(200)).body;
    expect(list.total).toBe(number - 1);
    expect(list.items[0]).toMatchObject({ number, publishedBy: 'Policy Admin', publishedOn: publishedOn(new Date()) });
    expect(list.items[1].number).toBe(before.number);
    const oldText = (await get(`admin/policy/versions/${list.items[1].id}`).expect(200)).body;
    expect(oldText).toEqual({ number: before.number, publishedOn: before.publishedOn, texts: before.texts });
    await get('admin/policy/versions/019b1000-0000-7000-8000-00000000ffff').expect(404);

    const audit = await db.query(`SELECT actor_user_id, details FROM audit_logs WHERE action = 'policy.publish' AND entity_id = $1`, [String(number)]);
    expect(audit.rows).toEqual([{ actor_user_id: admin.id, details: { from: before.number, to: number } }]);
  });
});
