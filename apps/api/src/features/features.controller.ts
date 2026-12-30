import { Body, Controller, Get, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { FEATURE_LOOKS, FEATURE_PLANS, FEATURES, type FeaturePlan, type FeatureRole } from '@aangan/validation';
import { IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { CleanText, IsReason } from '../common/validators.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { type FeatureRule, FeaturesAdminService, type FeatureState } from './features-admin.service.js';
import type { FeatureScope } from './features.service.js';

class WhyBody {
  @CleanText()
  @IsReason()
  reason!: string;
}
class ChangeBody extends WhyBody {
  @IsString()
  @MaxLength(40)
  feature!: string;

  @IsIn(['ALL', 'ROLE', 'PLAN', 'MEMBER'])
  scope!: FeatureScope;

  @IsOptional()
  @IsIn(FEATURES.panel.roles)
  role?: FeatureRole;

  @IsOptional()
  @IsIn(FEATURE_PLANS)
  plan?: FeaturePlan;

  @IsOptional()
  @IsUUID()
  memberId?: string;

  @IsIn(['ON', ...FEATURE_LOOKS, 'SAME'])
  to!: FeatureState | 'SAME';
}

/** Super Admin > Aangan control > "Features" (P1 Master Control; Phase 10.5). */
@ApiTags('admin')
@Controller('admin/features')
@UseGuards(SessionGuard, RolesGuard)
@Roles('SUPER_ADMIN')
export class FeaturesController {
  constructor(private readonly features: FeaturesAdminService) {}

  @Get()
  rules(@CurrentMember() admin: AuthMember): Promise<FeatureRule[]> {
    return this.features.rules(admin);
  }

  @Post()
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  change(@CurrentMember() admin: AuthMember, @Body() { reason, ...change }: ChangeBody): Promise<void> {
    return this.features.change(admin, change, reason);
  }

  @Post('reset')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  reset(@CurrentMember() admin: AuthMember, @Body() { reason }: WhyBody): Promise<void> {
    return this.features.reset(admin, reason);
  }
}
