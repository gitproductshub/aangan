import { HttpStatus, Injectable } from '@nestjs/common';
import { isFreeListings } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import { type SuperAdminChange, SuperAdminSetting } from '../settings/provider-setting.js';
import { placeWhere } from './listing-life.js';
import { refuse } from './listing-refusal.js';

/** P5 "tay ki hui limit" (owner, 25/12/2026): so many properties a customer has up for free at the same time. */
export const FREE_LISTINGS = 3;

/** Aangan control > Listings: the number, changed by Super Admin. A smaller one takes nothing down; it counts for the next one. */
@Injectable()
export class FreeListingsService {
  private readonly setting: SuperAdminSetting<number>;

  constructor(database: DatabaseService) {
    this.setting = new SuperAdminSetting(database, 'listings.free_per_customer', (stored) => (isFreeListings(stored) ? stored : null), 'listing.free_number.change');
  }

  async current(): Promise<number> {
    return (await this.setting.read()) ?? FREE_LISTINGS;
  }

  /** Free places of this member; null = no number for the role (its plan decides, Part 11). */
  async of(member: AuthMember): Promise<number | null> {
    return member.role === 'CUSTOMER' ? this.current() : null;
  }

  async change(by: SuperAdminChange, next: number): Promise<void> {
    await this.setting.change(by, next, await this.current());
  }
}

export const placesUsed = (db: Db, ownerId: string): Promise<number> => db.listing.count({ where: { ownerId, deletedAt: null, ...placeWhere(new Date()) } });

/** Before one more goes up: is a free place open? One at a time per member, so two taps never take the last place twice. */
export async function placeOpen(db: Db, member: AuthMember, most: number | null): Promise<boolean> {
  if (most === null) return true;
  await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`listing-places:${member.userId}`}, 0))`;
  return (await placesUsed(db, member.userId)) < most;
}
export async function takePlace(db: Db, member: AuthMember, most: number | null): Promise<void> {
  if (!(await placeOpen(db, member, most))) throw refuse('LISTING_PLACES_FULL', HttpStatus.CONFLICT);
}
