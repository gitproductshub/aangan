import { Injectable } from '@nestjs/common';
import type { AgreementLine } from '../agreements/agreement-view.js';
import { AgreementsService } from '../agreements/agreements.service.js';
import type { AuthMember } from '../auth/auth.service.js';
import { monthOf, todayDay } from '../broker/figures.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import { EnquiriesService, type EnquiryLine } from '../enquiries/enquiries.service.js';
import { STILL_THERE } from '../listings/listing-files.js';
import { mayAdd } from '../listings/listing-refusal.js';
import { marketOf } from '../listings/properties.service.js';
import { type OwnShop, ShopService } from './shop.service.js';

/** Home of a vendor (P6; Phase 8.8). */
export interface VendorBoard {
  /** Enquiries of the last months, the running one at the end. */
  months: { month: string; n: number }[];
  latest: EnquiryLine[];
  /** Work for builders and developers that both said yes to and that runs now: the newest, and how many in all. */
  works: { items: AgreementLine[]; total: number };
  stars: { n: number; stars: number | null };
  shop: { services: number; photos: number; videos: number; badge: OwnShop['badge'] };
}

const MONTHS_SHOWN = 6;
const PEOPLE_SHOWN = 5;
const WORKS_SHOWN = 3;

/** Only what this vendor has; the database checks it once more (row-level security). */
@Injectable()
export class BoardService {
  constructor(
    private readonly database: DatabaseService,
    private readonly enquiries: EnquiriesService,
    private readonly agreements: AgreementsService,
    private readonly shop: ShopService,
  ) {}

  async read(member: AuthMember): Promise<VendorBoard> {
    mayAdd(member);
    const { items, total } = await this.agreements.list(member, 'active', { limit: 10 });
    const { n, stars } = await this.shop.stars(member);
    const { badge } = await this.shop.read(member);
    const more = await this.database.run(marketOf(member), async (db) => ({
      months: await this.months(db, member),
      latest: await this.enquiries.latest(db, member, PEOPLE_SHOWN),
      services: await db.vendorService.count({ where: { ...STILL_THERE, shop: { userId: member.userId } } }),
      files: await db.vendorFile.groupBy({ by: ['kind'], where: { ...STILL_THERE, shop: { userId: member.userId } }, _count: true }),
    }));
    const files = (kind: string) => more.files.find((f) => f.kind === kind)?._count ?? 0;
    return { months: more.months, latest: more.latest, works: { items: items.slice(0, WORKS_SHOWN), total }, stars: { n, stars }, shop: { services: more.services, photos: files('PHOTO'), videos: files('VIDEO'), badge } };
  }

  /** Months as in India. */
  private async months(db: Db, member: AuthMember): Promise<VendorBoard['months']> {
    const now = todayDay();
    const months = Array.from({ length: MONTHS_SHOWN }, (_, i) => monthOf(now, i + 1 - MONTHS_SHOWN));
    const rows = await db.$queryRaw<{ month: string; n: number }[]>`
      SELECT to_char(date_trunc('month', created_at AT TIME ZONE 'Asia/Kolkata'), 'YYYY-MM-DD') AS month, count(*)::int AS n FROM enquiries
        WHERE to_id = ${member.userId}::uuid AND created_at >= ${new Date(`${months[0]}T00:00:00+05:30`)} GROUP BY 1`;
    return months.map((month) => ({ month, n: rows.find((r) => r.month === month)?.n ?? 0 }));
  }
}
