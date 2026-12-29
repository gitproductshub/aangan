import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { IsIn, IsOptional, IsUUID } from 'class-validator';
import { LIST_KINDS, type ListKind, type PropertyForm } from '@aangan/validation';
import { actorOf } from '../admin/members.service.js';
import type { AuthMember } from '../auth/auth.service.js';
import { ForALook } from '../auth/look.service.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { DatabaseService } from '../database/database.service.js';

class FormEntry {
  id!: string;
  en!: string;
  hi!: string | null;
  gu!: string | null;
  /** Property types: which questions are asked. */
  form!: PropertyForm | null;
}
class WhichList {
  @IsIn(LIST_KINDS)
  kind!: ListKind;
}
class OfCity {
  @IsOptional()
  @IsUUID()
  of?: string;
}
/** Super Admin's lists are short; a form never needs more at once. */
const MOST = 500;

/** Super Admin's lists (P1 Master data) as the forms of every member offer them: only what is shown, nothing private. */
@ApiTags('lists')
@Controller('lists')
@UseGuards(SessionGuard)
export class FormListsController {
  constructor(private readonly database: DatabaseService) {}

  /** `of`: the city, for its areas. */
  @Get(':kind')
  @ApiOkResponse({ type: [FormEntry] })
  @ForALook()
  async entries(@CurrentMember() member: AuthMember, @Param() { kind }: WhichList, @Query() { of }: OfCity): Promise<FormEntry[]> {
    const where = { kind, hiddenAt: null, parentId: kind === 'AREA' ? (of ?? null) : null };
    const rows = await this.database.run(actorOf(member), (db) => db.listEntry.findMany({ where, orderBy: { id: 'asc' }, take: MOST, select: { id: true, nameEn: true, nameHi: true, nameGu: true, form: true } }));
    return rows.map((e) => ({ id: e.id, en: e.nameEn, hi: e.nameHi, gu: e.nameGu, form: kind === 'PROPERTY' ? ((e.form ?? 'OTHER') as PropertyForm) : null }));
  }
}
