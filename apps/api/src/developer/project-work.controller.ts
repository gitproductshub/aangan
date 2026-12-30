import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsIn, IsOptional, ValidateBy, ValidateIf } from 'class-validator';
import { isMoneyAmount, isPercent, isProjectWorks, MONEY_WAYS, moneyAnswerOk, type MoneyFields, type MoneyFor, type MoneyWay, type ProjectWorks } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { Feature } from '../features/feature.decorator.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { type ListPage, ListQuery } from '../common/list-page.js';
import { CleanText } from '../common/validators.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { type MoneyLine, type MoneyOverview, ProjectWorkService } from './project-work.service.js';

/** The rules of the shared schema, so the form and the server say the same. */
const Fits = (name: string, validate: (value: unknown) => boolean) => ValidateBy({ name, validator: { validate, defaultMessage: () => name } });
const Answer = (field: keyof MoneyFields) => Fits(field, (value) => moneyAnswerOk(field, value));

class ProgressBody {
  @Fits('percent', isPercent)
  percent!: number;

  @Fits('works', isProjectWorks)
  works!: ProjectWorks;
}
class MoneyBody implements MoneyFields {
  @Answer('way')
  way!: MoneyWay;

  @Answer('what')
  what!: MoneyFor;

  @Answer('amount')
  amount!: number;

  @Answer('day')
  day!: string;

  @CleanText()
  @Answer('note')
  note!: string | null;
}
class PlanBody {
  @ValidateIf((_, value) => value !== null)
  @Fits('amount', isMoneyAmount)
  amount!: number | null;
}
class MoneyQuery extends ListQuery {
  @IsOptional()
  @IsIn(MONEY_WAYS)
  way?: MoneyWay;
}

/** How far a project of a developer is, and its money (P3 Project; Phase 7.5). Every route works only on his own projects; no log line shows an amount. */
@ApiTags('developer')
@Controller('developer/projects/:id')
@Feature('money')
@UseGuards(SessionGuard, RolesGuard)
@Roles('DEVELOPER')
export class ProjectWorkController {
  constructor(private readonly work: ProjectWorkService) {}

  @Post('progress')
  @Feature('projects')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async progress(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { percent, works }: ProgressBody): Promise<void> {
    await this.work.progress(member, id, percent, works);
  }

  @Get('money')
  overview(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<MoneyOverview> {
    return this.work.overview(member, id);
  }

  @Get('money/entries')
  list(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Query() { way, ...page }: MoneyQuery): Promise<ListPage<MoneyLine>> {
    return this.work.list(member, id, way, page);
  }

  @Post('money')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async add(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: MoneyBody): Promise<void> {
    await this.work.add(member, id, body);
  }

  @Post('money/plan')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async plan(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { amount }: PlanBody): Promise<void> {
    await this.work.plan(member, id, amount);
  }

  @Post('money/:entry')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async change(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Param('entry', ParseUUIDPipe) entry: string, @Body() body: MoneyBody): Promise<void> {
    await this.work.change(member, id, entry, body);
  }

  @Post('money/:entry/remove')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Param('entry', ParseUUIDPipe) entry: string): Promise<void> {
    await this.work.remove(member, id, entry);
  }

  @Post('money/:entry/restore')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async restore(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Param('entry', ParseUUIDPipe) entry: string): Promise<void> {
    await this.work.restore(member, id, entry);
  }
}

/** Super Admin looks at the money of one project (CLAUDE.md section 5); staff never. */
@ApiTags('admin')
@Controller('admin/project-money/:id')
@UseGuards(SessionGuard, RolesGuard)
@Roles('SUPER_ADMIN')
export class AdminProjectMoneyController {
  constructor(private readonly work: ProjectWorkService) {}

  @Get()
  overview(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<MoneyOverview> {
    return this.work.overview(admin, id);
  }

  @Get('entries')
  list(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Query() { way, ...page }: MoneyQuery): Promise<ListPage<MoneyLine>> {
    return this.work.list(admin, id, way, page);
  }
}
