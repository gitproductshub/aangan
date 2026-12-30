import { Injectable } from '@nestjs/common';
import type { NewsGroup } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { TwoFactorService } from '../auth/two-factor.service.js';
import type { Locale } from '../common/locale.js';
import { DatabaseService } from '../database/database.service.js';
import { SuperAdminSetting } from '../settings/provider-setting.js';
import { BrandService } from '../brand/brand.service.js';
import { ChangedTexts } from '../texts/changed-texts.service.js';
import { NEWS_KINDS, type NewsKind, newsWords } from './news-texts.js';

export interface NewsSwitches {
  /** Every kind, group by group, with its words in the language of the screen. */
  kinds: { kind: NewsKind; group: NewsGroup; title: string; text: string }[];
  off: NewsKind[];
  /** How Aangan came: nothing off. */
  defaults: NewsKind[];
}
const read = (stored: unknown): NewsKind[] | null => (Array.isArray(stored) ? NEWS_KINDS.filter((k) => stored.includes(k)) : null);

/** Aangan control > Notifications (V4-11 "Super Admin Master Control se har notification type on/off"; Phase 10.2). The database itself looks at the stored list (app_tell). */
@Injectable()
export class NewsSwitchService {
  private readonly setting: SuperAdminSetting<NewsKind[]>;

  constructor(
    database: DatabaseService,
    private readonly twoFactor: TwoFactorService,
    private readonly texts: ChangedTexts,
    private readonly brand: BrandService,
  ) {
    this.setting = new SuperAdminSetting(database, 'news.off', read, 'news.kinds.change');
  }

  async view(locale: Locale): Promise<NewsSwitches> {
    const [changed, { brand }] = await Promise.all([this.texts.current('NEWS'), this.brand.current()]);
    const kinds = NEWS_KINDS.map((kind) => {
      const { title, text } = newsWords(kind, null, locale, changed, brand.name) ?? { title: kind, text: '' };
      return { kind, group: kind.split('.')[0] as NewsGroup, title, text };
    });
    return { kinds, off: (await this.setting.read()) ?? [], defaults: [] };
  }

  async change(admin: AuthMember, wanted: string[], reason: string): Promise<void> {
    const by = { userId: admin.userId, twoFactorVerifiedAt: await this.twoFactor.requireFresh(admin), reason };
    const before = (await this.setting.read()) ?? [];
    const next = NEWS_KINDS.filter((k) => wanted.includes(k));
    if (next.length === before.length && next.every((k) => before.includes(k))) return;
    await this.setting.change(by, next, before);
  }
}
