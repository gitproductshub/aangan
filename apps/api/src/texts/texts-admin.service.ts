import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { renamed, type TextArea, textHoles, textProblem } from '@aangan/validation';
import { actorOf } from '../admin/members.service.js';
import { writeAudit } from '../audit/audit.js';
import type { AuthMember } from '../auth/auth.service.js';
import { TwoFactorService } from '../auth/two-factor.service.js';
import { type Locale, LOCALES } from '../common/locale.js';
import { DatabaseService } from '../database/database.service.js';
import { BrandService } from '../brand/brand.service.js';
import { ChangedTexts } from './changed-texts.service.js';
import { CATALOG, type InLanguages } from './text-catalog.js';

export interface TextView {
  key: string;
  was: InLanguages;
  now: InLanguages;
}
/** The new words for one text, or for the same words in several places. null = our own again. */
export interface NewText extends Record<Locale, string | null> {
  keys: string[];
}
const refuse = (code: string, status = HttpStatus.BAD_REQUEST) => new HttpException({ statusCode: status, code }, status);

/** Aangan control > Website, Words of the app, Messages (P1 "Master data aur content"; Phase 10.11). */
@Injectable()
export class TextsAdminService {
  constructor(
    private readonly database: DatabaseService,
    private readonly twoFactor: TwoFactorService,
    private readonly texts: ChangedTexts,
    private readonly brand: BrandService,
  ) {}

  /** The texts that stand on the server, ours and those of now. */
  async view(area: Exclude<TextArea, 'APP'>): Promise<TextView[]> {
    this.texts.forget(area);
    const [changed, { brand }] = await Promise.all([this.texts.current(area), this.brand.current()]);
    return [...CATALOG[area]].map(([key, ours]) => [key, renamed(ours, brand.name)] as const).map(([key, was]) => ({ key, was, now: { en: changed.en[key] ?? was.en, hi: changed.hi[key] ?? was.hi, gu: changed.gu[key] ?? was.gu } }));
  }

  async change(admin: AuthMember, area: TextArea, wanted: NewText[]): Promise<void> {
    await this.twoFactor.requireFresh(admin);
    const catalog = area === 'APP' ? null : CATALOG[area];
    const { name } = (await this.brand.current()).brand;
    const lines = wanted.flatMap(({ keys, ...next }) =>
      keys.flatMap((key) =>
        LOCALES.map((locale) => {
          const text = next[locale];
          if (!catalog) return { key, locale, text };
          const was = catalog.get(key)?.[locale];
          if (was === undefined || (was === null && text !== null)) throw refuse('NOT_FOUND', HttpStatus.NOT_FOUND);
          if (text !== null && textProblem(was!, text)) throw refuse('TEXT_NOT_RIGHT');
          return { key, locale, text: text === was || text === renamed(was, name) ? null : text };
        }),
      ),
    );
    // The website looks at each of its texts itself (`withChanges`); here only what can be seen without them.
    if (!catalog && wanted.some(({ en, hi, gu }) => new Set([en, hi, gu].filter((t) => t !== null).map((t) => textHoles(t).join())).size > 1)) throw refuse('TEXT_NOT_RIGHT');
    await this.database.run(actorOf(admin), async (db) => {
      const before = await db.changedText.findMany({ where: { area, key: { in: wanted.flatMap((w) => w.keys) } }, select: { key: true, locale: true, text: true } });
      const was = new Map(before.map((b) => [`${b.key} ${b.locale}`, b.text]));
      const changes = lines.filter((l) => (was.get(`${l.key} ${l.locale}`) ?? null) !== l.text);
      if (changes.length === 0) return;
      for (const { key, locale, text } of changes) {
        const id = { area_key_locale: { area, key, locale } };
        if (text === null) await db.changedText.delete({ where: id });
        else await db.changedText.upsert({ where: id, create: { area, key, locale, text }, update: { text } });
      }
      // The same words in several places are one change for him.
      for (const { keys } of wanted) {
        const mine = changes.filter((c) => keys.includes(c.key));
        const [first] = mine;
        if (!first) continue;
        const words = Object.fromEntries(LOCALES.flatMap((locale) => mine.filter((c) => c.key === first.key && c.locale === locale).map((c) => [locale, { from: was.get(`${c.key} ${locale}`) ?? catalog?.get(c.key)?.[locale] ?? null, to: c.text }])));
        await writeAudit(db, { actorUserId: admin.userId, actorRole: 'SUPER_ADMIN', action: 'text.change', entityType: 'text', entityId: area, details: { key: first.key, places: new Set(mine.map((c) => c.key)).size, words } });
      }
    });
    this.texts.forget(area);
  }
}
