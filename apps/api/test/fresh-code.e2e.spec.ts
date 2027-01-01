import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA, ROUTE_ARGS_METADATA } from '@nestjs/common/constants';
import { ModulesContainer } from '@nestjs/core';
import { getMetadataStorage } from 'class-validator';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { AuthMember } from '../src/auth/auth.service.js';
import { TwoFactorService } from '../src/auth/two-factor.service.js';
import { createApp } from '../src/bootstrap.js';
import { memberWithSessions } from './session-helpers.js';
import { testConfig } from './test-config.js';

const DAILY = 'daily work with one property or request: a reason where somebody is refused, a line in the change log, can be changed again';
/**
 * P1 Master Control: "Khatarnak kaam par confirmation, wajah likhna aur dobara 2-factor". Every route of Super Admin that changes something asks for the
 * authenticator code again, or stands here with why it need not. A new route fails until it does one of the two.
 */
const NO_CODE: Record<string, string> = {
  'admin/2fa/confirm': 'this IS the code',
  'admin/notes': 'his own note',
  'admin/notes/:id/done': 'his own note',
  'admin/notes/:id/back': 'his own note',
  'admin/approvals/approve': DAILY,
  'admin/members/:id/approve': DAILY,
  'admin/members/:id/reject': DAILY,
  'admin/members/:id/logout': 'the member logs in again',
  'admin/policy/draft': 'a draft nobody sees; publishing asks',
  'admin/policy/draft/translate': 'a draft nobody sees; publishing asks',
  'admin/policy/draft/discard': 'a draft nobody sees; publishing asks',
  'admin/demo/invites/:id/end': 'ends a link; nobody loses anything',
  'admin/settings-file/check': 'only looks',
  'admin/login/test-email': 'a test to himself',
  'admin/login/test-captcha': 'a test',
  'admin/phone-changes/:id/number': 'only looks, and is written down',
  'admin/shops/:id/number': 'only looks, and is written down',
  'admin/papers/files/:id/look': 'only looks, and is written down',
  'admin/phone-changes/:id/refuse': DAILY,
  'admin/rera/:id/refuse': DAILY,
  'admin/reviews/:id/show': DAILY,
  'admin/reviews/:id/refuse': DAILY,
  'admin/shops/:id/refuse': DAILY,
  'admin/lists': 'a word of a list; can be taken out and put back',
  'admin/lists/:id': 'a word of a list; can be taken out and put back',
  'admin/lists/:id/remove': 'a word of a list; can be taken out and put back',
  'admin/lists/:id/back': 'a word of a list; can be taken out and put back',
  'admin/ads/:of/:id/yes': DAILY,
  'admin/ads/:of/:id/no': DAILY,
  'admin/banners': 'a banner; can be switched off, and removing has Undo',
  'admin/banners/order': 'the order of the banners',
  'admin/banners/:id': 'a banner; can be changed again',
  'admin/banners/:id/photo': 'a banner; can be changed again',
  'admin/banners/:id/on': 'a banner; can be changed again',
  'admin/banners/:id/off': 'a banner; can be changed again',
  'admin/banners/:id/remove': 'a banner; removing has Undo',
  'admin/banners/:id/restore': 'a banner; removing has Undo',
  'admin/events': 'an event is off until it is switched on, and removing has Undo',
  'admin/events/:id': 'an event; can be changed again',
  'admin/events/:id/photo': 'an event; can be changed again',
  'admin/events/:id/on': 'an event; can be changed again',
  'admin/events/:id/off': 'an event; can be changed again',
  'admin/events/:id/remove': 'an event; removing has Undo',
  'admin/events/:id/restore': 'an event; removing has Undo',
  'admin/brand/pictures/:kind': 'only a picture for the preview; publishing it asks for the code',
  'admin/listings/together': DAILY,
  'admin/listings/together/hide': DAILY,
  'admin/listings/:id/approve': DAILY,
  'admin/listings/:id/reject': DAILY,
  'admin/listings/:id/reports-done': DAILY,
  'admin/listings/:id/correct': DAILY,
  'admin/listings/:id/files': DAILY,
  'admin/listings/:id/sold': DAILY,
  'admin/listings/:id/renew': DAILY,
  'admin/listings/:id/end': DAILY,
  'admin/listings/:id/hide': DAILY,
  'admin/listings/:id/show': DAILY,
  'admin/checks/doubles/:id/different': DAILY,
  'admin/checks/doubles/:id/remove': DAILY,
  'admin/checks/doubles/:id/join': DAILY,
  'admin/checks/photos/:id/fine': DAILY,
  'admin/checks/photos/:id/files/:file/remove': DAILY,
  'admin/locker/doors/:id/:step': DAILY,
  'admin/projects/:id/approve': DAILY,
  'admin/projects/:id/reject': DAILY,
  'admin/payments/:id/found': DAILY,
  'admin/payments/:id/not-found': DAILY,
  'admin/payment/tested': 'only asks the company whether the Rs 1 came',
  'admin/watch/alerts/seen': 'only a mark',
  'admin/watch/alerts/:id/seen': 'only a mark',
};
const NEW = 'something new; its own card says what it does';
/** With the code, but without a reason. */
const NO_REASON: Record<string, string> = {
  'admin/payment': 'the locked screen (V5-17): what was and what is stands in the record',
  'admin/payment/keys': 'the same screen; of the keys only the company goes into the record',
  'admin/payment/test': 'he pays one rupee to himself; that it came stands in the record',
  'admin/policy/publish': 'the text itself says it, and every version stays',
  'admin/texts': 'the new words say it, and the old ones stand in the change log',
  'admin/demo/apply': 'the rules it uses have their reason',
  'admin/demo/invites': NEW,
  'admin/team/super-admins': NEW,
  'admin/staff': NEW,
  'admin/staff/:id/role': 'the new role says it',
  'admin/staff-roles': NEW,
  'admin/staff-roles/:id': 'the rights themselves say it',
  'admin/members': NEW,
  'admin/deletions/data/:id/ready': 'a yes to what the member asked',
  'admin/phone-changes/:id/approve': 'a yes to what the member asked',
  'admin/rera/:id/approve': 'a yes to what the member asked',
  'admin/rera/:id/again': 'a yes to what the member asked',
  'admin/shops/:id/approve': 'a yes to what the member asked',
  'admin/shops/:id/again': 'a yes to what the member asked',
  'admin/test-panel/open': 'only test accounts',
  'admin/own/open': 'his own work as Aangan; every step stands in the change log',
  'admin/test-panel/empty': 'only test accounts',
  'admin/test-panel/fill': 'only test accounts',
};

const POST = 1;
const [BODY, QUERY, PARAM] = ['3', '4', '5'];
type Class = { prototype: object };

describe('Dangerous work of Super Admin (P1 Master Control)', () => {
  let app: INestApplication;
  let db: pg.Client;
  beforeAll(async () => {
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    app = await createApp(testConfig());
    await app.init();
  });
  afterAll(async () => {
    await app.close();
    await db.end();
  });

  it('every changing route asks for the authenticator code before anything else, and why; the others are on the reviewed lists', async () => {
    const { id } = await memberWithSessions(db, testConfig().hashSecret, { role: 'SUPER_ADMIN' });
    const admin = { userId: id, role: 'SUPER_ADMIN', status: 'ACTIVE', sessionKind: 'admin', rights: [], rowsPerPage: 20 } as unknown as AuthMember;
    const asked = vi.spyOn(TwoFactorService.prototype, 'requireFresh').mockRejectedValue(new Error('the code first'));
    const noCode: string[] = [];
    const noReason: string[] = [];
    for (const module of app.get(ModulesContainer).values()) {
      for (const { instance, metatype } of module.controllers.values()) {
        const type = metatype as unknown as Class;
        const root = Reflect.getMetadata(PATH_METADATA, type) as string;
        if (!/^admin(\/|$)/.test(root)) continue;
        for (const name of Object.getOwnPropertyNames(type.prototype)) {
          const handler = (instance as Record<string, unknown>)[name];
          if (typeof handler !== 'function' || Reflect.getMetadata(METHOD_METADATA, handler) !== POST) continue;
          const route = `${root}/${Reflect.getMetadata(PATH_METADATA, handler) as string}`.replace(/\/+$/, '');
          const args: unknown[] = [];
          let reason = false;
          for (const [key, { index }] of Object.entries((Reflect.getMetadata(ROUTE_ARGS_METADATA, type, name) ?? {}) as Record<string, { index: number }>)) {
            const kind = key.split(':')[0];
            args[index] = kind === BODY || kind === QUERY ? { reason: 'Because of the test' } : kind === PARAM ? randomUUID() : key.includes('custom') ? admin : { headers: {}, append: () => undefined };
            if (kind !== BODY) continue;
            const body = (Reflect.getMetadata('design:paramtypes', type.prototype, name) as (new () => object)[])[index]!;
            reason = getMetadataStorage().getTargetValidationMetadatas(body, '', false, false).some((m) => m.propertyName === 'reason');
          }
          asked.mockClear();
          await Promise.resolve()
            .then(() => (handler as (...a: unknown[]) => unknown).apply(instance, args))
            .catch(() => undefined);
          if (asked.mock.calls.length === 0) noCode.push(route);
          else if (!reason) noReason.push(route);
        }
      }
    }
    asked.mockRestore();
    await db.query('DELETE FROM users WHERE id = $1', [id]);
    expect(noCode.sort()).toEqual(Object.keys(NO_CODE).sort());
    expect(noReason.sort()).toEqual(Object.keys(NO_REASON).sort());
  });
});
