import 'reflect-metadata';
import { GUARDS_METADATA, METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import type { INestApplication } from '@nestjs/common';
import { ModulesContainer } from '@nestjs/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FEATURES, type FeatureKey, type FeatureRole } from '@aangan/validation';
import { FEATURE } from '../src/features/feature.decorator.js';
import { AllErrorsFilter } from '../src/common/all-errors.filter.js';
import { createApp } from '../src/bootstrap.js';
import { SessionGuard } from '../src/auth/session.guard.js';
import { testConfig } from './test-config.js';

// Security audit 17 Dec (owner rules 4 + 10): deny by default. Every route needs the login check unless it is on this
// short list of public routes, each with its reason. A new route without the check fails here until someone decides.
const PUBLIC: Record<string, string> = {
  'GET health': 'health check for the host',
  'GET health/ready': 'readiness for the deploy',
  'GET app/version-policy': 'minimum website version for the auto-refresh (V5-19); no personal data',
  'GET support/contact': "Aangan's own support number",
  'GET policy': 'the live Terms / Privacy text, public for everybody (V3-2)',
  'POST payment-messages/:company': 'messages of Razorpay / Cashfree: only with the signature of the company, each heard once (company-pay.e2e.spec.ts)',
  'GET captcha/config': 'public site key for the captcha box',
  'POST otp/email/send': 'before login; captcha + rate limit',
  'POST otp/email/verify': 'before login; attempt lock + rate limit',
  'GET auth/session': 'answers who is logged in (or nobody)',
  'GET auth/login-options': 'which login buttons to show',
  'POST auth/login/email': 'login with a code',
  'POST auth/google/start': 'login with Google; captcha',
  'GET auth/google/callback': 'Google redirect; state + nonce',
  'GET auth/register/prefill': 'registration ticket cookie',
  'POST auth/register/forget': 'registration ticket cookie',
  'POST auth/register/check': 'after the email is proven',
  'POST auth/register': 'registration; email proof',
  'POST auth/invite': 'demo invite: role and days of a 10-letter random code; rate limit',
  'GET auth/2fa': 'needs the half-done-login cookie; answers step null without it',
  'POST auth/2fa/complete': 'needs the half-done-login cookie + authenticator code; wrong-code lock + rate limit',
  'POST auth/2fa/cancel': 'forgets the half-done-login cookie',
  'POST auth/unlock': 'lock screen: needs the locked login\'s own cookie + authenticator code; 5 tries, then logged out',
  'POST auth/lock': 'needs the signed 7-day link token from the email; rate limit',
  'GET site/home': 'start page of the public website: open properties of real members, own list of fields (site.e2e.spec.ts)',
  'GET site/properties': 'search of the public website: as site/home, 20 on a page',
  'GET site/places': 'cities and areas for the filters of the public website; Super Admin\'s lists',
  'GET site/properties/:id': 'page of one open property: own list of fields, never the owner, address, pin or papers (site.e2e.spec.ts)',
  'GET site/properties/:id/photo': 'the cover of an open property as a small JPEG, for the preview of a link',
  'GET site/off': 'which pages of the website Super Admin switched off, and what stands there instead; nothing about anybody',
  'GET site/brand': 'name, colour and links of the branding, as they stand on the website',
  'GET site/brand/:file': 'the logo and the app icon, as they stand on the website',
  'GET site/texts': 'the words of the website and the panels that Super Admin wrote in another way; nothing else',
  'GET site/pages': 'sitemap of the public website: ids of the open properties and projects of real members and the day they changed',
  'GET site/map': 'map view of the public website: as site/properties, only circles of about 500 m, 200 at most',
  'GET site/map-look': 'which company draws the map; no data of anybody; the free amount of a company is guarded (map.service.ts)',
  'GET site/brokers': 'Directory > Brokers: what a broker wrote for everybody, own list of fields, never number, email or account id (broker-profile.e2e.spec.ts); 20 on a page',
  'GET site/builders': 'Directory > Builders: what a builder wrote for everybody and the RERA number with the badge, own list of fields (builder-company.e2e.spec.ts); 20 on a page',
  'GET site/builders/:id': 'public page of one company: as site/builders',
  'GET site/events': 'offers, expos and seminars that Super Admin put on the website; 20 on a page (events.e2e.spec.ts)',
  'GET site/events/:id': 'one of them, own list of fields (events.e2e.spec.ts)',
  'GET site/events/:id/photo': 'its photo for link previews, only of an open one',
  'GET site/projects': 'Township and plotting: the projects of developers that are up, own list of fields; 20 on a page (developer-projects.e2e.spec.ts)',
  'GET site/projects/:id': 'public page of one project that is up, own list of fields: prices and how many units are free, never which one (builder-units.e2e.spec.ts); only of the plots of a developer number, size and status, as the PDF asks (developer-projects.e2e.spec.ts)',
  'GET site/projects/:id/photo': 'its first photo for link previews, only of an open project of a real company',
  'GET site/vendors': 'Directory > Vendors: what a vendor wrote for everybody, own list of fields, never number, email or account id (vendor-shop.e2e.spec.ts); 20 on a page',
  'GET site/vendors/:id': 'public page of one shop: as site/vendors',
  'GET site/properties/:id/services': '"Services near this property": at most 6 shops of its city, the same fields as site/vendors (vendor-near.e2e.spec.ts)',
  'GET site/home-setup': 'Home Setup Package: shops of one city for four kinds of work, the same fields as site/vendors, at most 20 each (vendor-near.e2e.spec.ts)',
  'GET site/brokers/:id': 'public page of one broker: as site/brokers',
  'POST site/message': '"Contact us" of the website; captcha, 3 a day from one number, 50 a day in all',
  'GET files/:id/:size': 'one photo / video / PDF: needs the signed link, which the API gives only to who may see it; 1-2 hours',
  'GET map/pictures/:z/:x/:y': 'one picture of the map: needs the signed address, which the API gives only after a login; 1-2 days',
  'GET live/probe': 'proves the live line streams through the proxies (ready, then done after 3 s); no data',
};
const METHODS = ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'];

// What somebody of Sales may ask for (P2 Team): each one looked at; what it gives is only of the own company, and only what is theirs.
const SUPPORT = ['GET help-articles', 'GET my-tickets', 'GET my-tickets/:id', 'GET my-tickets/:id/files/:file/:size', 'GET my-tickets/numbers', 'GET my-tickets/people', 'POST my-tickets', 'POST my-tickets/:id/messages/:message/files', 'POST my-tickets/:id/rate', 'POST my-tickets/:id/reply', 'POST my-tickets/:id/seen'];
const NEWS = ['GET news', 'GET news/choices', 'GET news/numbers', 'POST news/choices', 'POST news/device', 'POST news/device/off', 'POST news/read'];
const SALES = [
  'GET builder/dashboard',
  ...['GET builder/leads', 'GET builder/leads/:id', 'GET builder/leads/numbers'],
  ...['GET builder/projects', 'GET builder/projects/:id', 'GET builder/projects/:id/units', 'GET builder/projects/:id/units/counts', 'GET builder/projects/summary', 'GET builder/visits'],
  ...['POST builder/leads', 'POST builder/leads/:id/note', 'POST builder/leads/:id/opened', 'POST builder/leads/:id/status', 'POST builder/leads/:id/visit', 'POST builder/leads/:id/visit/answer'],
  // Help for everybody with a login (Phase 9.2).
  ...SUPPORT,
  ...NEWS,
].sort();

describe('Deny by default (security audit)', () => {
  let app: INestApplication;
  beforeAll(async () => {
    app = await createApp(testConfig());
    await app.init();
  });
  afterAll(() => app.close());

  it('every route has the login check or is on the reviewed public list', () => {
    const open: string[] = [];
    const whileLocked: string[] = [];
    for (const module of app.get(ModulesContainer).values()) {
      for (const { metatype } of module.controllers.values()) {
        if (!metatype) continue;
        const base = String(Reflect.getMetadata(PATH_METADATA, metatype) ?? '');
        const classGuards: unknown[] = Reflect.getMetadata(GUARDS_METADATA, metatype) ?? [];
        for (const name of Object.getOwnPropertyNames(metatype.prototype)) {
          const handler = metatype.prototype[name] as object;
          const method = Reflect.getMetadata(METHOD_METADATA, handler) as number | undefined;
          if (method === undefined) continue;
          const guards: unknown[] = [...classGuards, ...(Reflect.getMetadata(GUARDS_METADATA, handler) ?? [])];
          const sub = String(Reflect.getMetadata(PATH_METADATA, handler) ?? '');
          const route = `${METHODS[method] ?? method} ${[base, sub].filter((x) => x && x !== '/').join('/')}`;
          if (Reflect.getMetadata('aangan:allowLocked', handler) ?? Reflect.getMetadata('aangan:allowLocked', metatype)) whileLocked.push(route);
          if (!guards.includes(SessionGuard)) open.push(route);
        }
      }
    }
    // On the lock screen (Phase 2.9) works "Log out" and nothing else of what needs a login.
    expect(whileLocked).toEqual(['POST auth/logout']);
    expect(open.filter((r) => !(r in PUBLIC))).toEqual([]);
    // The list itself stays honest: no entry for a route that no longer exists.
    expect(Object.keys(PUBLIC).filter((r) => !open.includes(r))).toEqual([]);
  });

  it('Master Control (Phase 10.5): every route of the member panels belongs to a feature, to the panel, or was looked at and always works', () => {
    const always: string[] = [];
    const part: string[] = [];
    const loose: string[] = [];
    const wrong: string[] = [];
    for (const module of app.get(ModulesContainer).values()) {
      for (const { metatype } of module.controllers.values()) {
        if (!metatype) continue;
        const of = <T>(key: string, handler: object) => (Reflect.getMetadata(key, handler) ?? Reflect.getMetadata(key, metatype)) as T | undefined;
        for (const name of Object.getOwnPropertyNames(metatype.prototype)) {
          const handler = metatype.prototype[name] as object;
          const method = Reflect.getMetadata(METHOD_METADATA, handler) as number | undefined;
          const roles = method === undefined ? undefined : of<string[]>('aangan:roles', handler);
          const members = roles?.filter((role) => role !== 'SUPER_ADMIN' && role !== 'STAFF') ?? [];
          if (members.length === 0) continue;
          const route = `${METHODS[method!] ?? method} ${[Reflect.getMetadata(PATH_METADATA, metatype), Reflect.getMetadata(PATH_METADATA, handler)].filter((x) => x && x !== '/').join('/')}`;
          const mark = of<string>(FEATURE, handler);
          if (mark === 'ALWAYS') always.push(route);
          else if (mark === 'PANEL') part.push(route);
          else if (mark && Object.hasOwn(FEATURES, mark)) {
            if (!members.some((role) => FEATURES[mark as FeatureKey].roles.includes(role as FeatureRole))) wrong.push(route);
          }
          else loose.push(route);
        }
      }
    }
    expect(loose).toEqual([]);
    expect(wrong).toEqual([]);
    // Support, the news of his account and agreements that run: these stay also when a whole panel is off.
    const AGREED = ['GET agreements', 'GET agreements/:id', 'GET agreements/:id/customers', 'GET agreements/:id/deals', 'GET agreements/line', 'GET agreements/numbers', ...['accept', 'counter', 'deals/:deal/got', 'end', 'mark', 'reject', 'withdraw'].map((x) => `POST agreements/:id/${x}`)];
    // What he pays Aangan (Phase 11.4).
    const BILLS = ['GET my-bills', 'GET my-bills/:id', 'GET my-bills/:id/photo/:size', 'GET my-bills/now', 'POST my-bills', 'POST my-bills/:id/look', 'POST my-bills/:id/page', 'POST my-bills/:id/photo', 'POST my-bills/:id/sent', 'POST my-bills/place'];
    expect(always.sort()).toEqual([...SUPPORT, ...NEWS, ...AGREED, ...BILLS, 'GET builder/team/offers', 'POST builder/team/offers/:id/join', 'GET my-plan', 'GET my-plan/choices'].sort());
    // Home of each panel, and asking for a new agreement (which kinds: Phase 10.8).
    const HOME = ['broker', 'builder', 'developer', 'vendor'].map((role) => `GET ${role}/dashboard`);
    const ASK = ['GET agreements/:id/units', 'GET agreements/projects', 'GET agreements/properties', 'GET brokers', 'GET my-listings/:id/broker', 'GET my-listings/:id/brokers', 'POST agreements', 'POST agreements/:id/customers', 'POST agreements/:id/customers/:claim/give'];
    // "Promote" (Phase 11.9).
    const PLACES = ['GET my-places', 'GET my-places/links', 'POST my-places/:of/:id/photo', 'POST my-places/:of/:id/remove', 'POST my-places/:of/:id/restore', ...['banners', 'events'].flatMap((x) => [`POST my-places/${x}`, `POST my-places/${x}/:id`])];
    expect(part.sort()).toEqual([...HOME, ...PLACES, 'GET customer/home', 'GET customer/start', 'POST customer/answers', 'POST customer/mode', ...ASK].sort());
  });

  it('the team of a company (Phase 6.4): only the reviewed routes are open to Sales, and none that a builder himself could not use', () => {
    const open = { MANAGER: [] as string[], SALES: [] as string[], OUT: [] as string[] };
    for (const module of app.get(ModulesContainer).values()) {
      for (const { metatype } of module.controllers.values()) {
        if (!metatype) continue;
        const of = <T>(key: string, handler: object) => (Reflect.getMetadata(key, handler) ?? Reflect.getMetadata(key, metatype)) as T | undefined;
        for (const name of Object.getOwnPropertyNames(metatype.prototype)) {
          const handler = metatype.prototype[name] as object;
          const method = Reflect.getMetadata(METHOD_METADATA, handler) as number | undefined;
          const team = method === undefined ? undefined : of<(keyof typeof open)[]>('aangan:team', handler);
          if (!team) continue;
          expect(of<string[]>('aangan:roles', handler)).toContain('BUILDER');
          const route = `${METHODS[method!] ?? method} ${[Reflect.getMetadata(PATH_METADATA, metatype), Reflect.getMetadata(PATH_METADATA, handler)].filter((x) => x && x !== '/').join('/')}`;
          for (const role of team) open[role].push(route);
        }
      }
    }
    expect(open.SALES.sort()).toEqual(SALES);
    expect(open.OUT.sort()).toEqual([...SUPPORT, ...NEWS, 'GET builder/team/offers', 'POST builder/team/offers/:id/join'].sort());
    for (const route of ['GET builder/company', 'POST builder/company', 'POST builder/team/:id/role', 'POST enquiries/auto-reply']) expect(open.MANAGER).not.toContain(route);
  });

  it('an unplanned error answers with an error ID and no stack, path or SQL', () => {
    let sent: { code: number; body: Record<string, unknown> } | undefined;
    const host = {
      getType: () => 'http',
      switchToHttp: () => ({ getResponse: () => ({ status: (code: number) => ({ json: (body: Record<string, unknown>) => (sent = { code, body }) }) }) }),
    };
    new AllErrorsFilter({} as never).catch(new Error('relation "users" does not exist at /home/app/db.ts:1'), host as never);
    expect(sent?.code).toBe(500);
    expect(sent?.body).toMatchObject({ statusCode: 500, code: 'INTERNAL_ERROR' });
    expect(String(sent?.body.errorId)).toMatch(/^[0-9a-f]{10}$/);
    expect(JSON.stringify(sent?.body)).not.toMatch(/relation|home|users/);
  });
});
