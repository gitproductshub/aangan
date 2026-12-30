import { Body, Controller, Get, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayUnique, IsArray, IsIn, IsOptional, ValidateNested } from 'class-validator';
import { AGREEMENT_KINDS, type AgreementKindName } from '@aangan/validation';
import { ReasonBody } from '../admin/members.controller.js';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { CleanText, IsAanganLine, IsAnswerDays } from '../common/validators.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import type { AanganLine } from './aangan-line.js';
import { AGREEMENT_DEFAULTS, type AgreementRules, AgreementRulesService } from './agreement-rules.service.js';

class LineBody implements AanganLine {
  @CleanText()
  @IsAanganLine()
  en!: string;

  @CleanText()
  @IsAanganLine()
  hi!: string;

  @CleanText()
  @IsAanganLine()
  gu!: string;
}
/** What is not there stays as it is. */
class RulesBody extends ReasonBody {
  @IsOptional()
  @IsAnswerDays()
  days?: number;

  @IsOptional()
  @ValidateNested()
  @Type(() => LineBody)
  line?: LineBody;

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsIn(AGREEMENT_KINDS, { each: true })
  off?: AgreementKindName[];
}

/** Aangan control > Agreements (V4-6 "Super Admin settings"; Phase 10.8). The records themselves cannot be changed by anybody. */
@ApiTags('admin')
@Controller('admin/agreement-rules')
@UseGuards(SessionGuard, RolesGuard)
@Roles('SUPER_ADMIN')
export class AgreementRulesController {
  constructor(private readonly rules: AgreementRulesService) {}

  @Get()
  async view(): Promise<AgreementRules & { defaults: AgreementRules }> {
    return { ...(await this.rules.current()), defaults: AGREEMENT_DEFAULTS };
  }

  @Post()
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async change(@CurrentMember() admin: AuthMember, @Body() { reason, ...wanted }: RulesBody): Promise<void> {
    await this.rules.change(admin, wanted, reason);
  }
}
