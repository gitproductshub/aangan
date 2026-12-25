import { Injectable } from '@nestjs/common';
import { isPerDay } from '@aangan/validation';
import { DatabaseService } from '../database/database.service.js';
import { type SuperAdminChange, SuperAdminSetting } from '../settings/provider-setting.js';

/** V5-24 "rozana limit": what one member may do in one day. */
export type Daily = 'listings' | 'enquiries';
export const PER_DAY: Record<Daily, number> = { listings: 5, enquiries: 10 };

const DAY_MS = 86_400_000;
const INDIA_MS = 5.5 * 3_600_000;
/** Midnight in India: the count of the day starts again. */
export const today = (now: Date): Date => new Date(Math.floor((now.getTime() + INDIA_MS) / DAY_MS) * DAY_MS - INDIA_MS);

/** Aangan control > Listings: the two numbers, changed by Super Admin. */
@Injectable()
export class PerDayService {
  private readonly settings: Record<Daily, SuperAdminSetting<number>>;

  constructor(database: DatabaseService) {
    const read = (stored: unknown) => (isPerDay(stored) ? stored : null);
    this.settings = {
      listings: new SuperAdminSetting(database, 'listings.per_day', read, 'listing.per_day.change'),
      enquiries: new SuperAdminSetting(database, 'enquiries.per_day', read, 'enquiry.per_day.change'),
    };
  }

  async most(what: Daily): Promise<number> {
    return (await this.settings[what].read()) ?? PER_DAY[what];
  }

  async change(what: Daily, by: SuperAdminChange, next: number): Promise<void> {
    await this.settings[what].change(by, next, await this.most(what));
  }
}
