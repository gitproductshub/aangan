import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { actorOf, type MemberRole, withTests } from '../admin/members.service.js';
import type { AuthMember } from '../auth/auth.service.js';
import { decryptText } from '../common/crypto.js';
import { type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService } from '../database/database.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { refuse } from '../listings/listing-refusal.js';
import { memberSearch } from '../search/member-search.js';
import { AgreementRulesService } from './agreement-rules.service.js';
import { type Stand, STANDS, standWhere } from './agreement-state.js';
import { type AgreementLine, agreementLine, type AgreementRecord, agreementRecord, RECORD, VERSIONS } from './agreement-view.js';
import { coversOf } from './agreements.service.js';
import { type DealLine, dealLine } from './project-sales.service.js';

/** So many stand on the page of one record. */
const MOST_DEALS = 100;

/** As the one who sent it reads it: `other` is the one who was asked. */
export interface AdminAgreementLine extends AgreementLine {
  from: string;
}
interface AgreementPerson {
  id: string;
  fullName: string;
  role: MemberRole;
  city: string | null;
  email: string;
  phone: string | null;
  /** The account is closed; the record stays. */
  closed: boolean;
}
export interface AdminAgreementFull extends AgreementRecord {
  from: AgreementPerson;
  to: AgreementPerson;
  /** The property as it is now. `there` = its page opens; deleted or not, its address stays readable here. null = it is not about one. */
  listing: { id: string; there: boolean; deletedAt: string | null; address: string | null } | null;
  /** The same for the project of a builder (Phase 6.6). */
  project: { id: string; there: boolean; deletedAt: string | null; address: string | null } | null;
  /** What was sold of the project by it, with the commission: the newest ones (Phase 6.7). */
  deals: DealLine[];
  /** Of test accounts ("Switch panel"). */
  test: boolean;
}
export type AgreementNumbers = Record<Stand, number> & { total: number };
export interface AdminAgreementFilter {
  stand?: Stand;
  q?: string;
  /** Those of the test accounts, and only those; without it none of them. */
  test?: '1';
}

const PERSON = { select: { id: true, fullName: true, role: true, city: true, email: true, phoneEncrypted: true, status: true } } as const;

/** "AG-00012", "ag 12" or "12": the number on the paper. */
const paperNumber = (q: string): number | null => {
  const [, digits] = /^(?:ag)?[\s-]*0*(\d{1,9})$/i.exec(q) ?? [];
  return digits ? Number(digits) : null;
};

/** Super Admin > Agreements (V4-6 "the proof comes to Aangan"; owner, 25/12/2026): every record stays readable here, also when its property was deleted or an account closed. */
@Injectable()
export class AdminAgreementsService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly rules: AgreementRulesService,
  ) {}

  async list(admin: AuthMember, input: ListQuery & AdminAgreementFilter): Promise<ListPage<AdminAgreementLine>> {
    const now = new Date();
    const { stand, q, test } = input;
    const where: Prisma.AgreementWhereInput = { AND: [test ? { isTest: true } : {}, stand ? standWhere(stand, now) : {}, q ? this.search(q) : {}] };
    return this.database.run(test ? withTests(admin) : actorOf(admin), async (db) => {
      const page = await readListPage(
        admin.role,
        input,
        'desc',
        ({ where: from, ...rest }) => db.agreement.findMany({ where: { AND: [where, from] }, ...rest, include: { versions: { ...VERSIONS.versions } } }),
        () => db.agreement.count({ where }),
      );
      const covers = await coversOf(db, this.config.hashSecret, page.items);
      return { ...page, items: page.items.map((a) => ({ ...agreementLine(a, a.fromId, covers.get(a.id) ?? null, now), from: a.fromName })) };
    });
  }

  async numbers(admin: AuthMember, test?: '1'): Promise<AgreementNumbers> {
    const now = new Date();
    return this.database.run(test ? withTests(admin) : actorOf(admin), async (db) => {
      const counts = {} as Record<Stand, number>;
      for (const stand of STANDS) counts[stand] = await db.agreement.count({ where: { AND: [test ? { isTest: true } : {}, standWhere(stand, now)] } });
      return { ...counts, total: STANDS.reduce((n, stand) => n + counts[stand], 0) };
    });
  }

  async one(admin: AuthMember, id: string): Promise<AdminAgreementFull> {
    const { line } = await this.rules.current();
    return this.database.run(withTests(admin), async (db) => {
      const row = await db.agreement.findUnique({ where: { id }, include: { ...RECORD, from: PERSON, to: PERSON, listing: { select: { id: true, deletedAt: true, addressEncrypted: true, owner: { select: { status: true } } } }, project: { select: { id: true, deletedAt: true, address: true } } } });
      if (!row) throw refuse('AGREEMENT_GONE', HttpStatus.NOT_FOUND);
      const { from, to, listing, project } = row;
      const covers = await coversOf(db, this.config.hashSecret, [row]);
      return {
        ...agreementRecord(row, row.fromId, covers.get(row.id) ?? null, new Date(), line),
        from: this.person(from, row.fromName),
        to: this.person(to, row.toName),
        listing: listing && {
          id: listing.id,
          there: listing.deletedAt === null && listing.owner.status !== 'CLOSED',
          deletedAt: listing.deletedAt?.toISOString() ?? null,
          address: listing.addressEncrypted ? decryptText(this.config.hashSecret, 'listing-address', listing.addressEncrypted) : null,
        },
        project: project && { id: project.id, there: project.deletedAt === null, deletedAt: project.deletedAt?.toISOString() ?? null, address: project.address },
        deals: project ? (await db.projectDeal.findMany({ where: { agreementId: id }, orderBy: { id: 'desc' }, take: MOST_DEALS })).map(dealLine) : [],
        test: row.isTest,
      };
    });
  }

  /** With the name as it stood on the paper that day; everything else as it is now. */
  private person({ phoneEncrypted, status, role, ...who }: Prisma.UserGetPayload<typeof PERSON>, fullName: string): AgreementPerson {
    return { ...who, fullName, role: role as MemberRole, phone: phoneEncrypted ? decryptText(this.config.hashSecret, 'phone', phoneEncrypted) : null, closed: status === 'CLOSED' };
  }

  /** The number on the paper, a name on it, or the member as he is now (email, full phone number). */
  private search(q: string): Prisma.AgreementWhereInput {
    const number = paperNumber(q);
    const has = { contains: q, mode: 'insensitive' } as const;
    const member = memberSearch(this.config.hashSecret, q);
    return { OR: [...(number === null ? [] : [{ number }]), { fromName: has }, { toName: has }, { from: member }, { to: member }] };
  }
}
