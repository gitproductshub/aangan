import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsBoolean, IsIn, IsOptional, IsString, MaxLength, ValidateBy, type ValidationArguments } from 'class-validator';
import { Transform } from 'class-transformer';
import { cleanText, isPaymentPlan, LIMITS, type PaymentStep, type ProjectKind, UNIT_STATES, unitAnswerOk, type UnitFields, UNITS, type UnitState } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { ForALook } from '../auth/look.service.js';
import { Roles, RolesGuard, Team } from '../auth/roles.guard.js';
import { Feature } from '../features/feature.decorator.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { type ListPage, ListQuery } from '../common/list-page.js';
import { CleanText } from '../common/validators.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import type { UnitCounts, UnitLine } from './unit-view.js';
import { UnitsService } from './units.service.js';

const Answer = () => ValidateBy({ name: 'answer', validator: { validate: (value, args) => unitAnswerOk((args as ValidationArguments).property as keyof UnitFields, value), defaultMessage: () => 'answer' } });
class UnitAnswers {
  @Answer()
  kind!: ProjectKind;

  @Answer()
  bhk!: number | null;

  @Answer()
  area!: number | null;

  @Answer()
  price!: number | null;
}
class AddUnitsBody extends UnitAnswers {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(UNITS.once)
  @Transform(({ value }: { value: unknown }) => (Array.isArray(value) ? value.map((n) => (typeof n === 'string' ? cleanText(n) : (n as unknown))) : value))
  @ArrayUnique((name: unknown) => String(name).toLowerCase())
  @ValidateBy({ name: 'names', validator: { validate: (value) => Array.isArray(value) && value.every((n) => unitAnswerOk('name', n)), defaultMessage: () => 'names' } })
  names!: string[];
}
class SaveUnitBody extends UnitAnswers {
  @CleanText()
  @Answer()
  name!: string;

  /** Size and price also for all other free ones of this kind. */
  @IsBoolean()
  all!: boolean;
}
class StatusBody {
  /** What the member saw: somebody else may have been first. */
  @IsIn(UNIT_STATES)
  from!: UnitState;

  @IsIn(UNIT_STATES)
  to!: UnitState;
}
class PlanBody {
  @Transform(({ value }: { value: unknown }) => (Array.isArray(value) ? value.map((s: unknown) => (s && typeof s === 'object' && 'what' in s && typeof s.what === 'string' ? { ...s, what: cleanText(s.what) } : s)) : value))
  @ValidateBy({ name: 'plan', validator: { validate: isPaymentPlan, defaultMessage: () => 'plan' } })
  steps!: PaymentStep[];
}
class UnitsQuery extends ListQuery {
  @IsOptional()
  @IsIn(UNIT_STATES)
  status?: UnitState;

  @IsOptional()
  @IsString()
  @MaxLength(LIMITS.search)
  q?: string;
}

/** The units of a project of the own company (P2; Phase 6.3), and the plots of a developer (P3; Phase 7.4). */
@ApiTags('builder')
@Controller('builder/projects/:id')
@Feature('projects')
@UseGuards(SessionGuard, RolesGuard)
@Roles('BUILDER', 'DEVELOPER')
@Team('MANAGER')
export class UnitsController {
  constructor(private readonly units: UnitsService) {}

  @Get('units')
  @Team('MANAGER', 'SALES')
  @ForALook()
  list(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Query() query: UnitsQuery): Promise<ListPage<UnitLine>> {
    return this.units.list(member, id, query);
  }

  @Get('units/counts')
  @Team('MANAGER', 'SALES')
  @ForALook()
  counts(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<UnitCounts> {
    return this.units.counts(member, id);
  }

  /** For the map of the plots. */
  @Get('plots')
  @ForALook()
  plots(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<UnitLine[]> {
    return this.units.plots(member, id);
  }

  @Post('units')
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  add(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: AddUnitsBody): Promise<{ added: number; there: number }> {
    return this.units.add(member, id, body);
  }

  @Post('units/:unit/save')
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  save(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Param('unit', ParseUUIDPipe) unit: string, @Body() body: SaveUnitBody): Promise<{ changed: number }> {
    return this.units.save(member, id, unit, body);
  }

  @Post('units/:unit/status')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async status(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Param('unit', ParseUUIDPipe) unit: string, @Body() { from, to }: StatusBody): Promise<void> {
    await this.units.status(member, id, unit, from, to);
  }

  @Post('units/:unit/remove')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Param('unit', ParseUUIDPipe) unit: string): Promise<void> {
    await this.units.remove(member, id, unit);
  }

  /** "Undo" of `remove`. */
  @Post('units/:unit/restore')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async restore(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Param('unit', ParseUUIDPipe) unit: string): Promise<void> {
    await this.units.restore(member, id, unit);
  }

  @Post('plan')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async plan(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: PlanBody): Promise<void> {
    await this.units.plan(member, id, body.steps);
  }
}
