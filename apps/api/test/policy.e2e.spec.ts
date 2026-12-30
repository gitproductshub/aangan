import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { LIMITS, POLICY_LOCALES, type PolicySide, type PolicyTexts } from '@aangan/validation';
import { createApp } from '../src/bootstrap.js';
import { publishedOn } from '../src/policy/policy.service.js';
import { FREE_LETTERS } from '../src/translation/translation.service.js';
import { FAKE_MARK, FakeTranslator } from './fake-translator.js';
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
  /** What Super Admin writes, and what the draft then holds (the test translator puts "हि:" / "ગુ:" in front). */
  const english = (word: string): PolicySide => side(word, `${word} one`, `${word} two`);
  const translated = (en: PolicySide) => {
    const to = (l: 'hi' | 'gu') => side(`${FAKE_MARK[l]}:${en.heading}`, ...en.points.map((p) => `${FAKE_MARK[l]}:${p}`));
    return { en, hi: to('hi'), gu: to('gu') };
  };
  const waiting = (en: PolicySide) => ({ en, hi: side(''), gu: side('') });
  const publish = (rev: number, askAgain = true, cookie?: string) => post('admin/policy/publish', { rev, askAgain }, cookie);
  const translator = new FakeTranslator();
  const view = async () => (await get('admin/policy').expect(200)).body as { live: { number: number; publishedOn: string; texts: PolicyTexts }; draft: { rev: number; texts: PolicyTexts } | null };

  beforeAll(async () => {
    config = testConfig({ GEMINI_API_KEY: 'test-key', GEMINI_API_URL: await translator.start() });
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    admin = await memberWithSessions(db, config.hashSecret, { role: 'SUPER_ADMIN', name: 'Policy Admin' });
  });
  beforeEach(async () => {
    translator.status = 200;
    translator.asked.length = 0;
    await db.query('DELETE FROM policy_drafts');
    await db.query('DELETE FROM translation_usage');
  });
  afterAll(async () => {
    await db.end();
    await app.close();
    await translator.stop();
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
    const one = (await change({ rev: 0, index: 1, english: english('Saved') }).expect(200)).body;
    expect(one.texts.terms[1]).toEqual(translated(english('Saved')));
    const two = (await change({ rev: one.rev, change: 'add', english: english('New') }).expect(200)).body;
    expect(two.rev).toBe(one.rev + 1);
    expect(two.texts.terms).toHaveLength(before.terms.length + 1);
    const last = before.terms.length;
    const three = (await change({ rev: two.rev, change: 'up', index: last }).expect(200)).body;
    expect(three.texts.terms[last - 1]).toEqual(translated(english('New')));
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
    const first = (await change({ rev: 0, english: english('A') }).expect(200)).body;
    expect((await change({ rev: 0, english: english('B') }).expect(409)).body.code).toBe('POLICY_DRAFT_CHANGED');
    const both = await Promise.all(['C', 'D'].map((w) => change({ rev: first.rev, english: english(w) })));
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    const { rev } = (await view()).draft ?? { rev: 0 };
    await change({ rev, change: 'up', index: 0 }).expect(409);
    await change({ rev, change: 'save', index: LIMITS.policySections, english: english('E') }).expect(409);
    await db.query('DELETE FROM policy_drafts');
    const [x, y] = await Promise.all(['X', 'Y'].map((w) => change({ rev: 0, english: english(w) })));
    expect([x?.status, y?.status].sort()).toEqual([200, 409]);
  });

  it('wrong input is refused: no English, too long, unknown fields, untidy text, nothing written', async () => {
    const good = english('Ok');
    const bad: unknown[] = [
      undefined,
      'x',
      { heading: 'a' },
      { en: good },
      { ...good, html: '<b>' },
      side('a'.repeat(LIMITS.policyHeading + 1), 'x'),
      side('a', 'x'.repeat(LIMITS.policyPoint + 1)),
      side('a', ...Array.from({ length: LIMITS.policyPoints + 1 }, () => 'x')),
      side('a', ...Array.from({ length: 5 }, () => 'x'.repeat(1400))),
      side(' a', 'x'),
      side('a', ''),
      { heading: 'a', points: 'x' },
      side('', 'x'),
    ];
    for (const e of bad) await change({ rev: 0, english: e }).expect(400);
    await change({ rev: 0, english: good, section: translated(good) }).expect(400);
    const all = translated(good);
    for (const s of [null, 'x', good, { en: good, hi: good }, { ...all, fr: good }, { ...all, gu: side(' a', 'x') }, { ...all, gu: side('a', '') }, { en: side(''), hi: side(''), gu: side('', 'x') }])
      await change({ rev: 0, section: s }).expect(400);
    await change({ rev: 0, doc: 'other', english: good }).expect(400);
    await change({ rev: 0, change: 'replace', english: good }).expect(400);
    await change({ rev: 0, index: -1, english: good }).expect(400);
    await post('admin/policy/draft/translate', { rev: 0 }).expect(400);
    expect((await view()).draft).toBeNull();
    expect(translator.asked).toEqual([]);
  });

  it('only new English lines are translated; every other line keeps its Hindi and Gujarati, word for word', async () => {
    const { live } = await view();
    const old = live.texts.privacy[0]!;
    // A point taken out and a new one added: the others keep the words members already agreed to.
    const [first = '', ...rest] = old.en.points;
    const en = side(old.en.heading, ...rest, 'Write to Aangan & Co');
    const draft = (await change({ rev: 0, doc: 'privacy', english: en }).expect(200)).body;
    const name = { hi: 'आंगन', gu: 'આંગણ' };
    for (const l of ['hi', 'gu'] as const) {
      expect(draft.texts.privacy[0][l]).toEqual(side(old[l].heading, ...old[l].points.slice(1), `${FAKE_MARK[l]}:Write to ${name[l]} & Co`));
    }
    expect(translator.asked.map((a) => a.target).sort()).toEqual(['gu', 'hi']);
    for (const a of translator.asked) expect(a.q).toEqual(['Write to <span translate="no">Aangan</span> &amp; Co']);
    expect([...translator.keys]).toEqual(['test-key']);

    // Written back as it was: nothing to ask, and the live words are there again.
    translator.asked.length = 0;
    const back = (await change({ rev: draft.rev, doc: 'privacy', english: side(old.en.heading, first, ...rest) }).expect(200)).body;
    expect(back.texts).toEqual(live.texts);
    expect(translator.asked).toEqual([]);
  });

  it('translator down: the English is saved, publishing waits, "Try again" brings the rest', async () => {
    translator.status = 400;
    const en = english('Later');
    const draft = (await change({ rev: 0, change: 'add', english: en }).expect(200)).body;
    expect(draft.texts.terms.at(-1)).toEqual(waiting(en));
    expect((await publish(draft.rev).expect(409)).body.code).toBe('POLICY_NOT_READY');
    const again = () => post('admin/policy/draft/translate', { rev: draft.rev });
    expect((await again().expect(409)).body.code).toBe('TRANSLATE_FAILED');
    // A change that needs no translator works also now.
    expect((await change({ rev: draft.rev, doc: 'privacy', change: 'remove', index: 0 }).expect(200)).body.rev).toBe(draft.rev + 1);
    expect((await again().expect(409)).body.code).toBe('POLICY_DRAFT_CHANGED');
    translator.status = 200;
    const done = (await post('admin/policy/draft/translate', { rev: draft.rev + 1 }).expect(200)).body;
    expect(done.texts.terms.at(-1)).toEqual(translated(en));
    expect((await view()).draft).toEqual(done);
    // Only a heading so far (left with Back): kept, nothing to translate yet.
    translator.asked.length = 0;
    const half = (await change({ rev: done.rev, change: 'add', english: side('Half') }).expect(200)).body;
    expect(half.texts.terms.at(-1)).toEqual(waiting(side('Half')));
    expect(translator.asked).toEqual([]);
  });

  it('all three languages written by himself: kept word for word, the translator is never asked, also when it is off', async () => {
    translator.status = 400;
    const own = { en: side('Fees', 'No refund', 'Pay first'), hi: side('शुल्क', 'पैसा वापस नहीं', 'पहले भुगतान'), gu: side('ફી', 'પૈસા પાછા નહીં', 'પહેલા ચુકવણી') };
    const draft = (await change({ rev: 0, change: 'add', section: own }).expect(200)).body;
    expect(draft.texts.terms.at(-1)).toEqual(own);
    const index = draft.texts.terms.length - 1;

    // Hindi begun, Gujarati empty: only the empty language is filled in later, his own words stay.
    const half = { ...own, hi: side('शुल्क'), gu: side('') };
    const two = (await change({ rev: draft.rev, index, section: half }).expect(200)).body;
    expect(two.texts.terms[index]).toEqual(half);
    expect(translator.asked).toEqual([]);
    expect((await publish(two.rev).expect(409)).body.code).toBe('POLICY_NOT_READY');
    translator.status = 200;
    const three = (await post('admin/policy/draft/translate', { rev: two.rev }).expect(200)).body;
    expect(three.texts.terms[index]).toEqual({ ...half, gu: translated(own.en).gu });
    expect((await publish(three.rev).expect(409)).body.code).toBe('POLICY_NOT_READY');
    const four = (await change({ rev: three.rev, index, section: own }).expect(200)).body;
    await publish(four.rev, false).expect(200);
    expect((await http().get('/api/v1/policy?locale=gu').expect(200)).body.terms.at(-1)).toEqual(own.gu);

    // A word put right by hand counts more than the live one when the section is changed automatically later.
    translator.asked.length = 0;
    const better = { ...own, hi: side('शुल्क', 'रिफंड नहीं', 'पहले भुगतान') };
    const five = (await change({ rev: 0, index, section: better }).expect(200)).body;
    const six = (await change({ rev: five.rev, index, english: side('Fees', 'No refund', 'Pay later') }).expect(200)).body;
    expect(six.texts.terms[index].hi).toEqual(side('शुल्क', 'रिफंड नहीं', `${FAKE_MARK.hi}:Pay later`));
    expect(translator.asked.map((a) => a.q)).toEqual([['Pay later'], ['Pay later']]);
  });

  it('never more letters in a month than are free: the translator is not asked', async () => {
    await change({ rev: 0, english: english('Free') }).expect(200);
    const sent = translator.asked.reduce((n, a) => n + a.q.join('').length, 0);
    expect((await db.query('SELECT characters FROM translation_usage')).rows).toEqual([{ characters: sent }]);
    await db.query('UPDATE translation_usage SET characters = $1', [FREE_LETTERS]);
    const { rev } = (await view()).draft!;
    translator.asked.length = 0;
    const draft = (await change({ rev, english: english('Costs') }).expect(200)).body;
    expect(draft.texts.terms[0]).toEqual(waiting(english('Costs')));
    expect((await post('admin/policy/draft/translate', { rev: draft.rev }).expect(409)).body.code).toBe('TRANSLATE_LIMIT');
    expect(translator.asked).toEqual([]);
    expect((await db.query('SELECT characters FROM translation_usage')).rows).toEqual([{ characters: FREE_LETTERS }]);
  });

  it('publish: fresh code, complete, really changed, and exactly the draft that was shown', async () => {
    const live = (await view()).live;
    const half = (await change({ rev: 0, english: side('Half') }).expect(200)).body;
    await post('admin/policy/publish', { rev: half.rev }).expect(400);
    await db.query(`UPDATE sessions SET two_factor_verified_at = now() - interval '6 minutes' WHERE id = $1`, [admin.sessionIds[0]]);
    expect((await publish(half.rev).expect(403)).body.code).toBe('TWO_FACTOR_REQUIRED');
    await db.query(`UPDATE sessions SET two_factor_verified_at = now() WHERE id = $1`, [admin.sessionIds[0]]);
    expect((await publish(half.rev).expect(409)).body.code).toBe('POLICY_NOT_READY');
    // Refused = the draft is still there.
    expect((await view()).draft?.rev).toBe(half.rev);
    expect((await publish(half.rev + 1).expect(409)).body.code).toBe('POLICY_DRAFT_CHANGED');
    const same = (await change({ rev: half.rev, english: live.texts.terms[0]?.en }).expect(200)).body;
    expect((await publish(same.rev).expect(409)).body.code).toBe('POLICY_SAME');
    expect((await view()).live.number).toBe(live.number);
  });

  it('a new version: public at once, members agree again, old version kept, in the audit log', async () => {
    const member = await memberWithSessions(db, config.hashSecret);
    const cookie = member.cookies[0] ?? '';
    const agree = async (policyVersion: string) => (await post('account/consent', { acceptTerms: true, acceptPrivacy: true, policyVersion }, cookie)).status;
    const old = await livePolicyVersion(db);
    expect(await agree(old)).toBe(204);
    expect((await get('account/consent', cookie)).body).toEqual({ current: true, policyVersion: old, first: false });

    const before = (await view()).live;
    const word = `Changed ${before.number}`;
    const draft = (await change({ rev: 0, english: english(word) }).expect(200)).body;
    const both = await Promise.all([1, 2].map(() => publish(draft.rev)));
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    const number = before.number + 1;
    expect(both.find((r) => r.status === 200)?.body).toEqual({ number, publishedOn: publishedOn(new Date()) });

    const now = await view();
    expect(now.draft).toBeNull();
    expect(now.live).toMatchObject({ number, texts: draft.texts });
    expect((await http().get('/api/v1/policy?locale=hi').expect(200)).body).toMatchObject({ number, version: `v${number}`, terms: draft.texts.terms.map((s: PolicyTexts['terms'][number]) => s.hi) });

    expect((await get('account/consent', cookie)).body).toEqual({ current: false, policyVersion: `v${number}`, first: false });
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
    expect(audit.rows).toEqual([{ actor_user_id: admin.id, details: { from: before.number, to: number, askAgain: true } }]);
  });

  it('a small fix: who agreed is not asked, who never agreed to the last big change still is', async () => {
    const agreed = await memberWithSessions(db, config.hashSecret);
    const late = await memberWithSessions(db, config.hashSecret);
    const consent = async (cookie = '') => (await get('account/consent', cookie)).body as { current: boolean; policyVersion: string };
    const agree = (policyVersion: string, cookie = '') => post('account/consent', { acceptTerms: true, acceptPrivacy: true, policyVersion }, cookie);
    const release = async (askAgain: boolean) => {
      const { rev } = (await change({ rev: 0, english: english(`Text ${Math.random()}`) }).expect(200)).body;
      return `v${(await publish(rev, askAgain).expect(200)).body.number}`;
    };
    const first = await livePolicyVersion(db);
    for (const m of [agreed, late]) await agree(first, m.cookies[0]).expect(204);

    const big = await release(true);
    await agree(big, agreed.cookies[0]).expect(204);
    const fix = [await release(false), await release(false)];
    expect((await http().get('/api/v1/policy').expect(200)).body.version).toBe(fix[1]);
    expect(await consent(agreed.cookies[0])).toEqual({ current: true, policyVersion: fix[1], first: false });
    expect(await consent(late.cookies[0])).toEqual({ current: false, policyVersion: fix[1], first: false });

    // Before the big change: too old. The text read a moment before a small fix went live: enough.
    await agree(first, late.cookies[0]).expect(409);
    await agree(fix[0]!, late.cookies[0]).expect(204);
    expect((await consent(late.cookies[0])).current).toBe(true);

    // The next big change asks both again.
    await release(true);
    for (const m of [agreed, late]) expect((await consent(m.cookies[0])).current).toBe(false);
  });
});
