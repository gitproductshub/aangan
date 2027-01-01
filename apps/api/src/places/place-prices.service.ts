import { isDeepStrictEqual } from 'node:util';
import { BadRequestException, Injectable } from '@nestjs/common';
import { PAID_PLACES, type PaidPlace, placeHasDays, placeProblems, type PlaceTerms } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { TwoFactorService } from '../auth/two-factor.service.js';
import { DatabaseService } from '../database/database.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { SuperAdminSetting } from '../settings/provider-setting.js';

/** What one place costs and for how long, and whether it can be bought. */
export type PlacePrice = PlaceTerms & { what: PaidPlace; on: boolean };
export type PlacePrices = Record<PaidPlace, PlacePrice>;
type Stored = PlacePrice & Prisma.InputJsonObject;

const place = (what: PaidPlace, price: number, days: number | null): PlacePrice => ({ what, price, days, on: true });
/** Samples until Super Admin writes his own (DECISIONS.md "Part 11 Payment", rule 9). */
export const PLACE_DEFAULTS: PlacePrices = {
  PROPERTY: place('PROPERTY', 199, 7),
  PROJECT: place('PROJECT', 499, 7),
  SHOP: place('SHOP', 299, 30),
  BROKER: place('BROKER', 299, 30),
  BANNER: place('BANNER', 999, 30),
  EVENT: place('EVENT', 499, null),
};
export const PLACE_KEYS = PAID_PLACES.map((what) => ({ what, key: `places.${what}` }));

/** Only the known fields, in one order. null = not a place. */
function readPlace(what: PaidPlace, stored: unknown): PlacePrice | null {
  if (typeof stored !== 'object' || stored === null) return null;
  const { price, days, on } = { ...PLACE_DEFAULTS[what], ...(stored as Partial<PlacePrice>) };
  const next = { what, price, days: placeHasDays(what) ? days : null, on };
  return typeof on !== 'boolean' || placeProblems(what, next).length > 0 ? null : next;
}

/** What the paid places cost (P1 Plan and business; Phase 11.9): each is one setting of its own, as a plan is: change log, "Put it back" and the settings file work on it. */
@Injectable()
export class PlacePricesService {
  private readonly settings: Map<PaidPlace, SuperAdminSetting<Stored>>;

  constructor(
    database: DatabaseService,
    private readonly twoFactor: TwoFactorService,
  ) {
    this.settings = new Map(PLACE_KEYS.map(({ what, key }) => [what, new SuperAdminSetting<Stored>(database, key, (stored) => readPlace(what, stored) as Stored | null, 'place.change')]));
  }

  async one(what: PaidPlace): Promise<PlacePrice> {
    return (await this.settings.get(what)!.read()) ?? PLACE_DEFAULTS[what];
  }
  async all(): Promise<{ places: PlacePrices; defaults: PlacePrices }> {
    return { places: Object.fromEntries(await Promise.all(PAID_PLACES.map(async (what) => [what, await this.one(what)]))) as PlacePrices, defaults: PLACE_DEFAULTS };
  }

  /** It counts for who pays from now on. */
  async change(admin: AuthMember, what: PaidPlace, wanted: Omit<PlacePrice, 'what'>, reason: string): Promise<void> {
    const by = { userId: admin.userId, twoFactorVerifiedAt: await this.twoFactor.requireFresh(admin), reason };
    const next = readPlace(what, wanted);
    if (!next || placeProblems(what, wanted).length > 0) throw new BadRequestException({ code: 'PLACE_WRONG' });
    const now = await this.one(what);
    if (!isDeepStrictEqual(next, { ...now })) await this.settings.get(what)!.change(by, next as Stored, now as Stored);
  }
}
