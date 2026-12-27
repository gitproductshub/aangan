import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { actorOf, withTests } from '../admin/members.service.js';
import { writeAudit } from '../audit/audit.js';
import type { AuthMember } from '../auth/auth.service.js';
import { decryptText } from '../common/crypto.js';
import { LATE_MS, type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService } from '../database/database.service.js';
import type { AccountRole, Prisma } from '../generated/prisma/client.js';
import { refuse } from '../listings/listing-refusal.js';
import { LiveEvents } from '../live/live-events.js';
import { companyPeople } from './project-company.js';
import { PROJECT_FULL, PROJECT_LINE, PROJECT_STATES, type ProjectFull, projectFull, type ProjectLine, projectLine, type ProjectState } from './project-view.js';
import { plotsOf, unitsOf } from './unit-view.js';

/** The company of a project and the member who owns it, in full (owner, 24/12/2026: nothing is shortened for Super Admin). */
interface ProjectOwner {
  id: string;
  fullName: string;
  email: string;
  city: string | null;
  /** BUILDER or DEVELOPER. */
  role: AccountRole;
  company: string | null;
}
export interface AdminProjectLine extends ProjectLine {
  owner: ProjectOwner;
}
export interface AdminProjectFull extends ProjectFull {
  owner: ProjectOwner & { phone: string | null; rera: string | null };
  test: boolean;
}
export interface AdminProjectFilter {
  status?: ProjectState;
  q?: string;
  late?: '1';
  /** Only those of the test accounts; without it none of them. */
  test?: '1';
}
/** The numbers on the tabs. */
export interface ProjectNumbers {
  counts: Record<ProjectState, number>;
  /** Everything that was sent once: all but the drafts. */
  total: number;
}

const OWNER = { id: true, fullName: true, email: true, city: true, role: true } as const satisfies Prisma.UserSelect;
const COMPANY = { company: { select: { name: true, owner: { select: OWNER } } } } as const satisfies Prisma.ProjectInclude;
const THERE = { deletedAt: null, company: { owner: { status: { not: 'CLOSED' } } } } as const satisfies Prisma.ProjectWhereInput;

/** Super Admin about the projects of the builders and developers (P1 "Listing approval queue"; Phase 6.2). */
@Injectable()
export class AdminProjectsService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly live: LiveEvents,
  ) {}

  /** The waiting ones: the first one first. All others: the newest first. */
  async list(admin: AuthMember, input: ListQuery & AdminProjectFilter): Promise<ListPage<AdminProjectLine>> {
    const { status, q, late, test } = input;
    const has = { contains: q ?? '', mode: 'insensitive' } as const;
    const where: Prisma.ProjectWhereInput = {
      AND: [
        THERE,
        test ? { isTest: true } : {},
        { status: status ?? { not: 'DRAFT' } },
        q ? { OR: [{ name: has }, { areaText: has }, { area: { is: { nameEn: has } } }, { city: { is: { nameEn: has } } }, { company: { is: { OR: [{ name: has }, { owner: { OR: [{ fullName: has }, { email: has }] } }] } } }] } : {},
        late ? { sentAt: { lte: new Date(Date.now() - LATE_MS) } } : {},
      ],
    };
    return this.database.run(test ? withTests(admin) : actorOf(admin), async (db) => {
      const page = await readListPage(
        admin.role,
        input,
        status === 'WAITING' ? 'asc' : 'desc',
        ({ where: from, ...rest }) => db.project.findMany({ where: { AND: [where, from] }, ...rest, include: { ...PROJECT_LINE, ...COMPANY } }),
        () => db.project.count({ where }),
      );
      const units = await unitsOf(db, page.items.map((row) => row.id));
      return { ...page, items: page.items.map((row) => ({ ...projectLine(this.config.hashSecret, row, units.get(row.id)), owner: { ...row.company.owner, company: row.company.name } })) };
    });
  }

  async numbers(admin: AuthMember): Promise<ProjectNumbers> {
    return this.database.run(actorOf(admin), async (db) => {
      const groups = await db.project.groupBy({ by: ['status'], where: THERE, _count: true });
      const counts = Object.fromEntries(PROJECT_STATES.map((s) => [s, groups.find((g) => g.status === s)?._count ?? 0])) as ProjectNumbers['counts'];
      return { counts, total: counts.WAITING + counts.LIVE + counts.REJECTED };
    });
  }

  async one(admin: AuthMember, id: string): Promise<AdminProjectFull> {
    return this.database.run(withTests(admin), async (db) => {
      const row = await db.project.findFirst({
        where: { id, ...THERE },
        include: { ...PROJECT_FULL, company: { select: { name: true, owner: { select: { ...OWNER, phoneEncrypted: true, reraNumbers: { where: { status: 'VERIFIED' }, take: 1, select: { number: true } } } } } } },
      });
      if (!row) throw refuse('PROJECT_GONE', HttpStatus.NOT_FOUND);
      const { phoneEncrypted, reraNumbers, ...owner } = row.company.owner;
      return {
        ...projectFull(this.config.hashSecret, row, (await unitsOf(db, [id])).get(id), await plotsOf(db, id)),
        owner: { ...owner, company: row.company.name, phone: phoneEncrypted ? decryptText(this.config.hashSecret, 'phone', phoneEncrypted) : null, rera: reraNumbers[0]?.number ?? null },
        test: row.isTest,
      };
    });
  }

  /** Approve = everybody sees it. Reject (also one that is up already) = back to the builder with the reason. */
  async decide(admin: AuthMember, id: string, what: 'approve' | 'reject', reason: string | null): Promise<void> {
    const people = await this.database.run(withTests(admin), async (db) => {
      const [row] = await db.project.updateManyAndReturn({
        where: { id, ...THERE, status: { in: what === 'approve' ? ['WAITING'] : ['WAITING', 'LIVE'] } },
        data: what === 'approve' ? { status: 'LIVE', approvedAt: new Date(), rejectReason: null } : { status: 'REJECTED', rejectReason: reason },
        select: { name: true, companyId: true, company: { select: { ownerId: true } } },
      });
      if (!row) throw refuse('PROJECT_CHANGED', HttpStatus.CONFLICT);
      await writeAudit(db, {
        actorUserId: admin.userId,
        actorRole: admin.role,
        action: what === 'approve' ? 'project.approve' : 'project.reject',
        // The builder is who it is about; the project stands in the details.
        entityType: 'user',
        entityId: row.company.ownerId,
        details: { projectId: id, property: row.name ?? '', ...(reason ? { reason } : {}) },
      });
      return companyPeople(db, row.companyId);
    });
    for (const who of people) this.live.tell(who, 'projects');
    this.live.tell(admin.userId, 'approvals');
  }
}
