import { Injectable, Logger } from '@nestjs/common';
import type { TextArea } from '@aangan/validation';
import type { Locale } from '../common/locale.js';
import { DatabaseService } from '../database/database.service.js';
import { type Changed, NO_CHANGE } from './changed.js';

const CACHE_MS = 15_000;

/** What Super Admin wrote in another way (Phase 10.11): asked for by the emails, the notifications and the website. */
@Injectable()
export class ChangedTexts {
  private readonly logger = new Logger('Texts');
  private readonly known = new Map<TextArea, { at: number; changed: Changed }>();

  constructor(private readonly database: DatabaseService) {}

  /** Never throws: without an answer of the database our own words go out. */
  async current(area: TextArea): Promise<Changed> {
    const known = this.known.get(area);
    if (known && Date.now() - known.at < CACHE_MS) return known.changed;
    try {
      const rows = await this.database.run({ kind: 'system', reason: 'changed texts' }, (db) => db.changedText.findMany({ where: { area }, select: { key: true, locale: true, text: true } }));
      const changed: Changed = { en: {}, hi: {}, gu: {} };
      for (const { key, locale, text } of rows) changed[locale as Locale][key] = text;
      this.known.set(area, { at: Date.now(), changed });
      return changed;
    } catch (error) {
      this.logger.error(`The changed texts did not come: ${error instanceof Error ? error.name : 'unknown error'}`);
      return known?.changed ?? NO_CHANGE;
    }
  }

  forget(area: TextArea): void {
    this.known.delete(area);
  }
}
