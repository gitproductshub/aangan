import { Injectable } from '@nestjs/common';
import { isVideoMinutes } from '@aangan/validation';
import { DatabaseService } from '../database/database.service.js';
import { type SuperAdminChange, SuperAdminSetting } from '../settings/provider-setting.js';

/** Owner, 25/12/2026: 4 minutes in place of the one of the PDF. */
export const VIDEO_MINUTES = 4;

/** Aangan control > Listings: how long the video of a property may be. A smaller number takes no video away; it counts for the next one. */
@Injectable()
export class VideoMinutesService {
  private readonly setting: SuperAdminSetting<number>;

  constructor(database: DatabaseService) {
    this.setting = new SuperAdminSetting(database, 'listings.video_minutes', (stored) => (isVideoMinutes(stored) ? stored : null), 'listing.video_minutes.change');
  }

  async current(): Promise<number> {
    return (await this.setting.read()) ?? VIDEO_MINUTES;
  }

  async change(by: SuperAdminChange, next: number): Promise<void> {
    await this.setting.change(by, next, await this.current());
  }
}
