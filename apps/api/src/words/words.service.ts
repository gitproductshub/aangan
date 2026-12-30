import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { BANNED_WORDS, bannedWordIn, isBannedWord, MOST_BANNED_WORDS } from '@aangan/validation';
import { actorOf } from '../admin/members.service.js';
import type { AuthMember } from '../auth/auth.service.js';
import { TwoFactorService } from '../auth/two-factor.service.js';
import { DatabaseService } from '../database/database.service.js';
import { SuperAdminSetting } from '../settings/provider-setting.js';

/** Somewhere a word of the list stands already: it was written before the word came into the list. */
export interface WordPlace {
  kind: 'LISTING' | 'PROJECT' | 'SHOP';
  id: string;
  /** Whose it is: a shop has no page of its own in the panel of Super Admin. */
  memberId: string;
  name: string;
  /** The text it stands in. */
  text: string;
}
const MOST_PLACES = 30;

const asWords = (stored: unknown): string[] | null => (Array.isArray(stored) ? [...new Set(stored.filter(isBannedWord))].slice(0, MOST_BANNED_WORDS) : null);

/** A text that others will read has a word of the list in it: refused, and the member is told which one. */
export function refuseWord(words: readonly string[], texts: readonly (string | null | undefined)[]): void {
  for (const text of texts) {
    const word = text ? bannedWordIn(text, words) : null;
    if (word !== null) throw new HttpException({ statusCode: HttpStatus.UNPROCESSABLE_ENTITY, code: 'WORD_NOT_ALLOWED', word }, HttpStatus.UNPROCESSABLE_ENTITY);
  }
}

/** "Spam aur banned words list" (P1 Listing aur complaint; Phase 10.10): one list for everything that members write for others to read. */
@Injectable()
export class WordsService {
  private readonly setting: SuperAdminSetting<string[]>;

  constructor(
    private readonly database: DatabaseService,
    private readonly twoFactor: TwoFactorService,
  ) {
    this.setting = new SuperAdminSetting<string[]>(database, 'words.banned', asWords, 'words.change');
  }

  async current(): Promise<readonly string[]> {
    return (await this.setting.read()) ?? BANNED_WORDS;
  }

  async change(admin: AuthMember, words: string[], reason: string): Promise<void> {
    const by = { userId: admin.userId, twoFactorVerifiedAt: await this.twoFactor.requireFresh(admin), reason };
    const now = [...(await this.current())];
    const next = asWords(words) ?? [];
    if (next.length === now.length && next.every((w) => now.includes(w))) return;
    await this.setting.change(by, next, now);
  }

  /** Where this word stands on the website now. The database finds the letters, the list decides whether it is the word. */
  places(admin: AuthMember, word: string): Promise<WordPlace[]> {
    const like = `%${word.replace(/ /g, '%')}%`;
    return this.database.run(actorOf(admin), async (db) => {
      const rows = await db.$queryRaw<WordPlace[]>`
        SELECT * FROM (
          (SELECT 'LISTING' AS kind, l.id::text, l.owner_id::text AS "memberId", COALESCE(t.name_en, '') AS name, concat_ws(' · ', l.area_text, l.school, l.hospital, l.description) AS text
            FROM listings l LEFT JOIN list_entries t ON t.id = l.type_id
            WHERE l.status IN ('WAITING', 'LIVE') AND l.deleted_at IS NULL AND NOT l.is_test AND NOT l.off_website AND concat_ws(' · ', l.area_text, l.school, l.hospital, l.description) ILIKE ${like} ORDER BY l.id DESC LIMIT 200)
          UNION ALL
          (SELECT 'PROJECT', p.id::text, c.owner_id::text, COALESCE(p.name, ''), concat_ws(' · ', p.name, p.area_text, p.address, p.about)
            FROM projects p JOIN companies c ON c.id = p.company_id
            WHERE p.status IN ('WAITING', 'LIVE') AND p.deleted_at IS NULL AND NOT p.is_test AND concat_ws(' · ', p.name, p.area_text, p.address, p.about) ILIKE ${like} ORDER BY p.id DESC LIMIT 200)
          UNION ALL
          (SELECT 'SHOP', s.id::text, s.user_id::text, COALESCE(s.name, ''), concat_ws(' · ', s.name, s.address, string_agg(concat_ws(' · ', v.name, v.about), ' · '))
            FROM vendor_shops s LEFT JOIN vendor_services v ON v.shop_id = s.id AND v.deleted_at IS NULL
            WHERE NOT s.is_test GROUP BY s.id HAVING concat_ws(' · ', s.name, s.address, string_agg(concat_ws(' · ', v.name, v.about), ' · ')) ILIKE ${like} ORDER BY s.id DESC LIMIT 200)
        ) x`;
      return rows.filter((r) => bannedWordIn(r.text, [word]) !== null).slice(0, MOST_PLACES).map((r) => ({ ...r, text: r.text.slice(0, 300) }));
    });
  }
}
