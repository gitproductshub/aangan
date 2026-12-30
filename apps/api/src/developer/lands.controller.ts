import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength, ValidateBy } from 'class-validator';
import { type AreaUnit, cleanRera, cleanText, LAND_PAPERS, landAnswerOk, type LandFields, landSizeFits, LIMITS, type PaperLine, type Pin } from '@aangan/validation';
import { Transform } from 'class-transformer';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { Feature } from '../features/feature.decorator.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { type ListPage, ListQuery } from '../common/list-page.js';
import { CleanLines, CleanText } from '../common/validators.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { type LandLine, LandsService } from './lands.service.js';

class LandsQuery extends ListQuery {
  @IsOptional()
  @CleanText()
  @IsString()
  @MaxLength(LIMITS.search)
  q?: string;
}
/** The rule of the shared schema, so the form and the server say the same. */
const Answer = (field: keyof LandFields) => ValidateBy({ name: field, validator: { validate: (v) => landAnswerOk(field, v), defaultMessage: () => field } });
/** Spaces around the numbers taken away, a RERA number always written the same way. Anything of another shape stays, and is refused. */
const CleanPapers = () =>
  Transform(({ value }) =>
    value !== null && typeof value === 'object'
      ? Object.fromEntries(Object.entries(value as Record<string, PaperLine>).map(([paper, p]) => [paper, typeof p?.no === 'string' ? { ...p, no: paper === 'RERA' ? cleanRera(p.no) : cleanText(p.no) } : p]))
      : value,
  );

class LandBody implements LandFields {
  @CleanText()
  @Answer('name')
  name!: string;

  @CleanText()
  @Answer('place')
  place!: string;

  @CleanText()
  @Answer('address')
  address!: string | null;

  @CleanText()
  @Answer('surveys')
  surveys!: string | null;

  @Answer('size')
  @ValidateBy({ name: 'sizeUnit', validator: { validate: (_, args) => landSizeFits(args?.object as LandBody), defaultMessage: () => 'size' } })
  size!: number | null;

  @Answer('unit')
  unit!: AreaUnit | null;

  @Answer('pin')
  pin!: Pin | null;

  @CleanLines()
  @Answer('note')
  note!: string | null;

  @CleanPapers()
  @Answer('papers')
  papers!: LandFields['papers'];
}
const landOf = ({ name, place, address, surveys, size, unit, pin, note, papers }: LandBody): LandFields => ({ name, place, address, surveys, size, unit, pin, note, papers: Object.fromEntries(LAND_PAPERS.map((p) => [p, papers[p]])) as LandFields['papers'] });

/** The land bank of a developer (P3 Company; Phase 7.2). Every route works only on the land of who is logged in; no log line shows a word of it. */
@ApiTags('developer')
@Controller('developer/lands')
@Feature('land')
@UseGuards(SessionGuard, RolesGuard)
@Roles('DEVELOPER')
export class LandsController {
  constructor(private readonly lands: LandsService) {}

  @Get()
  list(@CurrentMember() member: AuthMember, @Query() { q, ...page }: LandsQuery): Promise<ListPage<LandLine>> {
    return this.lands.list(member, q, page);
  }

  @Get(':id')
  one(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<LandLine> {
    return this.lands.one(member, id);
  }

  @Post()
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  add(@CurrentMember() member: AuthMember, @Body() body: LandBody): Promise<{ id: string }> {
    return this.lands.add(member, landOf(body));
  }

  @Post(':id')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async change(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: LandBody): Promise<void> {
    await this.lands.change(member, id, landOf(body));
  }

  @Post(':id/remove')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.lands.remove(member, id);
  }

  @Post(':id/restore')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async restore(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.lands.restore(member, id);
  }
}

/** Super Admin looks at the land of one developer (CLAUDE.md section 5); staff never. */
@ApiTags('admin')
@Controller('admin/lands')
@UseGuards(SessionGuard, RolesGuard)
@Roles('SUPER_ADMIN')
export class AdminLandsController {
  constructor(private readonly lands: LandsService) {}

  @Get(':ownerId')
  list(@CurrentMember() admin: AuthMember, @Param('ownerId', ParseUUIDPipe) ownerId: string, @Query() page: ListQuery): Promise<ListPage<LandLine>> {
    return this.lands.ofMember(admin, ownerId, page);
  }
}
