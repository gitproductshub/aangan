import { Body, Controller, Get, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayUnique, IsArray, IsBoolean, IsIn, IsInt, IsObject, IsString, MaxLength, ValidateNested } from 'class-validator';
import { type FeatureKey, type FeatureRole, LIMITS, PLAN_FEATURES, PLAN_ROLES, PLAN_TIERS, type PlanLimits, type PlanTier } from '@aangan/validation';
import { ReasonBody } from '../admin/members.controller.js';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { CleanText } from '../common/validators.js';
import { AlwaysOn } from '../features/feature.decorator.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { type MyPlan, MyPlanService, type PlanChoice } from './my-plan.service.js';
import { type AllPlans, PlansService } from './plans.service.js';

class NameBody {
  @CleanText()
  @IsString()
  @MaxLength(LIMITS.planName)
  en!: string;

  @CleanText()
  @IsString()
  @MaxLength(LIMITS.planName)
  hi!: string;

  @CleanText()
  @IsString()
  @MaxLength(LIMITS.planName)
  gu!: string;
}
/** The whole plan; each number is checked against the rules of the role (readPlan). */
class PlanBody extends ReasonBody {
  @IsIn(PLAN_ROLES)
  role!: FeatureRole;

  @IsIn(PLAN_TIERS)
  tier!: PlanTier;

  @ValidateNested()
  @Type(() => NameBody)
  name!: NameBody;

  @IsInt()
  price!: number;

  @IsInt()
  days!: number;

  @IsBoolean()
  on!: boolean;

  @IsObject()
  limits!: PlanLimits;

  @IsArray()
  @ArrayUnique()
  @IsIn(Object.values(PLAN_FEATURES).flat(), { each: true })
  features!: FeatureKey[];
}

/** Aangan control > Plans (P1 Plan; Phase 11.1): only Super Admin, never staff. */
@ApiTags('admin')
@Controller('admin/plans')
@UseGuards(SessionGuard, RolesGuard)
@Roles('SUPER_ADMIN')
export class PlansController {
  constructor(private readonly plans: PlansService) {}

  @Get()
  all(): Promise<{ plans: AllPlans; defaults: AllPlans }> {
    return this.plans.all();
  }

  @Post()
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async change(@CurrentMember() admin: AuthMember, @Body() { role, tier, reason, name, ...rest }: PlanBody): Promise<void> {
    await this.plans.change(admin, role, tier, { ...rest, name: { ...name } }, reason);
  }
}

/** "Plan and bills" of a member: which plan he has and how much of it is used. */
@ApiTags('plan')
@Controller('my-plan')
@UseGuards(SessionGuard, RolesGuard)
@Roles(...PLAN_ROLES)
@AlwaysOn()
export class MyPlanController {
  constructor(private readonly plan: MyPlanService) {}

  @Get()
  mine(@CurrentMember() member: AuthMember): Promise<MyPlan> {
    return this.plan.mine(member);
  }

  /** The plans of his role that can be chosen now: on the page of a feature that his plan does not have. */
  @Get('choices')
  choices(@CurrentMember() member: AuthMember): Promise<PlanChoice[]> {
    return this.plan.choices(member);
  }
}
